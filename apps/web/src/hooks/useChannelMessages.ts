import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_MESSAGE_LENGTH,
  type ArenaMatch,
  type Channel,
  type ChatMessage,
  type DirectMessage,
  type MessageAttachment,
  type MessageAttachmentInput,
  type MessageReaction,
  type MessageReplyTo,
  type PollData,
  type SelfDestructData,
} from '@kzzt/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fetchWithAuth } from '../lib/api';
import { getAccessToken } from '../lib/authToken';
import { CODE_BLOCK_CARET, CODE_BLOCK_TEMPLATE } from '../lib/codeBlock';
import {
  encodeMentions,
  filterMentionCandidates,
  findMentions,
  mentionQueryAt,
  type MentionCandidate,
} from '../lib/mentions';
import { socket } from '../lib/socket';
import { soundEffects } from '../lib/soundEffects';
import type { PickerTab } from '../components/ComposerPickerButtons';
import { AVAILABLE_COMMANDS, type SlashCommandItem } from '../components/SlashCommandMenu';
import { useAutoGrowTextarea } from './useAutoGrowTextarea';
import { useEmoticonSuggestion } from './useEmoticonSuggestion';
import i18n from '../i18n';

// While someone types, the server relays an update every 2 s at most
const TYPING_EXPIRY_MS = 6000;

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

interface ChannelMessagesOptions {
  activeChannel: Channel | null;
  activeChannelRef: React.MutableRefObject<Channel | null>;
  activeServerRef: React.RefObject<unknown>;
  isFriendsViewRef: React.MutableRefObject<boolean>;
  isVoiceChatOpenRef: React.MutableRefObject<boolean>;
  setVoiceChatUnread: SetState<number>;
  setDissolvingMessageIds: SetState<Set<string>>;
  /** Poll updates also reach private messages */
  setDmMessages: SetState<Record<string, DirectMessage[]>>;
  /** Mentionable members of the displayed server */
  mentionCandidates: MentionCandidate[];
  addRecentEmoji: (emoji: string) => void;
  ensureConnectedToSend: () => boolean;
  scrollToBottom: (force: boolean) => void;
  stopEditing: () => void;
  onAuthRequired: () => void;
  // Slash commands handled outside channels
  onOpenStealth: () => void;
  onOpenPoll: (channelId: string) => void;
  onToggleJam: () => void;
  // Owner or admin of the server: not held back by slow mode
  slowmodeExempt: boolean;
}

/**
 * Messages of the displayed channel: history, realtime events ("message:*", "typing:update"),
 * the input area with its @mentions, and the actions on a message. The connection and
 * server events stay in App.
 */
export function useChannelMessages({
  activeChannel,
  activeChannelRef,
  activeServerRef,
  isFriendsViewRef,
  isVoiceChatOpenRef,
  setVoiceChatUnread,
  setDissolvingMessageIds,
  setDmMessages,
  mentionCandidates,
  addRecentEmoji,
  ensureConnectedToSend,
  scrollToBottom,
  stopEditing,
  onAuthRequired,
  onOpenStealth,
  onOpenPoll,
  onToggleJam,
  slowmodeExempt,
}: ChannelMessagesOptions) {
  const { user, accessToken } = useAuth();
  const { toast } = useToast();

  // Slow mode: time (ms) until which each channel is locked for this user
  const [slowmodeUntil, setSlowmodeUntil] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const lastSentRef = useRef<{ channelId: string; content: string } | null>(null);
  // Slow mode turned off meanwhile: the lock goes away (the server no longer checks it either)
  const activeUntil = activeChannel?.slowmodeSeconds ? (slowmodeUntil[activeChannel.id] ?? 0) : 0;
  const slowmodeRemaining = Math.max(0, Math.ceil((activeUntil - now) / 1000));

  useEffect(() => {
    if (activeUntil <= Date.now()) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeUntil]);

  const lockSlowmode = (channelId: string, seconds: number) =>
    setSlowmodeUntil((prev) => ({ ...prev, [channelId]: Date.now() + seconds * 1000 }));

  // Refused by the server (slow mode turned on meanwhile, another device): lock and give the text back
  useEffect(() => {
    const onError = (data: { code: string; retryAfter?: number }) => {
      if (data.code !== 'SLOWMODE') return;
      const sent = lastSentRef.current;
      const channelId = sent?.channelId ?? activeChannelRef.current?.id;
      if (!channelId) return;
      lockSlowmode(channelId, data.retryAfter ?? 1);
      if (sent && sent.channelId === activeChannelRef.current?.id) {
        setInputContent((cur) => cur || sent.content);
      }
    };
    socket.on('error', onError);
    return () => {
      socket.off('error', onError);
    };
    // activeChannelRef is a stable ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After a send in a channel under slow mode
  const startSlowmode = (content: string) => {
    if (!activeChannel) return;
    lastSentRef.current = { channelId: activeChannel.id, content };
    if (activeChannel.slowmodeSeconds && !slowmodeExempt) {
      lockSlowmode(activeChannel.id, activeChannel.slowmodeSeconds);
    }
  };

  const [inputContent, setInputContent] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingAuthor, setTypingAuthor] = useState<string | null>(null);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  // Older pages of the displayed channel (scrolled through by useOlderMessages)
  const [channelHistory, setChannelHistory] = useState<{
    channelId: string | null;
    hasMore: boolean;
  }>({ channelId: null, hasMore: false });
  const [replyTarget, setReplyTarget] = useState<MessageReplyTo | null>(null);

  // Attachments and media
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [emojiPickerTab, setEmojiPickerTab] = useState<PickerTab>('emoji');

  // "+" menu
  const [isChannelPlusMenuOpen, setIsChannelPlusMenuOpen] = useState(false);
  const channelPlusMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (channelPlusMenuRef.current && !channelPlusMenuRef.current.contains(e.target as Node)) {
        setIsChannelPlusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Slash commands & self-destructing messages
  const [channelSelfDestructDuration, setChannelSelfDestructDuration] = useState<number | null>(
    null,
  );
  const [isChannelSlashMenuOpen, setIsChannelSlashMenuOpen] = useState(false);
  const [channelSlashFilter, setChannelSlashFilter] = useState('');
  const [channelSlashSelectedIndex, setChannelSlashSelectedIndex] = useState(0);
  // @name mentions: "@start" being typed, menu choice and names already picked
  const [mentionQuery, setMentionQuery] = useState<{ start: number; query: string } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const pickedMentionsRef = useRef<Map<string, string>>(new Map());

  const filteredChannelCommands = useMemo(() => {
    const cleanFilter = channelSlashFilter.toLowerCase().trim();
    return AVAILABLE_COMMANDS.filter(
      (cmd) =>
        cmd.name.toLowerCase().includes(cleanFilter) ||
        cmd.label.toLowerCase().includes(cleanFilter) ||
        cmd.description.toLowerCase().trim().includes(cleanFilter),
    );
  }, [channelSlashFilter]);

  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Shown "is typing" indicator: who it is, and its expiry timer
  const typingUserRef = useRef<string | null>(null);
  const typingClearRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const channelEmoticon = useEmoticonSuggestion(messageInputRef, inputContent, setInputContent);
  // Automatically adjust the height of the field (multi-line)
  useAutoGrowTextarea(messageInputRef, inputContent);

  // Load the active channel's message history (PostgreSQL)
  const fetchChannelMessages = useCallback(
    async (silent = false) => {
      if (!activeChannel || !accessToken) {
        if (!silent) setMessages([]);
        return;
      }

      if (!silent) {
        setIsLoadingMessages(true);
        setChannelHistory({ channelId: null, hasMore: false });
      }
      try {
        const response = await fetchWithAuth(
          `${API_BASE_URL}/api/channels/${activeChannel.id}/messages?limit=50`,
        );

        if (response.ok) {
          const data = await response.json();
          const fresh: ChatMessage[] = data.messages || [];
          if (silent) {
            setMessages((prev) => {
              const map = new Map(prev.map((m) => [m.id, m]));
              for (const m of fresh) {
                map.set(m.id, m);
              }
              return Array.from(map.values()).sort(
                (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
              );
            });
          } else {
            setMessages(fresh);
            setChannelHistory({ channelId: activeChannel.id, hasMore: !!data.nextCursor });
          }
        }
      } catch (err) {
        console.error('Erreur chargement messages:', err);
      } finally {
        if (!silent) setIsLoadingMessages(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeChannel?.id, accessToken],
  );

  useEffect(() => {
    fetchChannelMessages();
  }, [fetchChannelMessages]);

  // Selected file
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      toast.warning(
        i18n.t('useDirectMessages.theFileIsTooLarge'),
        i18n.t('useDirectMessages.fileLimitExceeded'),
      );
      return;
    }

    setSelectedFile(file);
    if (file.type.startsWith('image/')) {
      setFilePreviewUrl(URL.createObjectURL(file));
    } else {
      setFilePreviewUrl(null);
    }
  };

  const removeSelectedFile = () => {
    setSelectedFile(null);
    if (filePreviewUrl) {
      URL.revokeObjectURL(filePreviewUrl);
      setFilePreviewUrl(null);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const filteredMentions = useMemo(
    () => (mentionQuery ? filterMentionCandidates(mentionCandidates, mentionQuery.query) : []),
    [mentionQuery, mentionCandidates],
  );

  // Mentions recognized in the input: shown as an @NAME tag on a layer behind the field
  const inputMentions = useMemo(
    () =>
      inputContent.includes('@')
        ? findMentions(inputContent, pickedMentionsRef.current, mentionCandidates)
        : [],
    [inputContent, mentionCandidates],
  );
  const mentionBackdropRef = useRef<HTMLDivElement>(null);

  // Mention added from the right-click on a member: appended to the text already typed
  const mentionInChannel = (target: { id: string; username: string }) => {
    pickedMentionsRef.current.set(target.username, target.id);
    const next =
      `${inputContent}${inputContent && !inputContent.endsWith(' ') ? ' ' : ''}@${target.username} `.slice(
        0,
        MAX_MESSAGE_LENGTH,
      );
    setInputContent(next);
    requestAnimationFrame(() => {
      messageInputRef.current?.focus();
      messageInputRef.current?.setSelectionRange(next.length, next.length);
    });
  };

  // Picking a member: "@start" replaced with "@NAME", cursor placed right after
  const handleSelectMention = (member: MentionCandidate) => {
    if (!mentionQuery) return;
    const before = inputContent.slice(0, mentionQuery.start);
    const after = inputContent.slice(mentionQuery.start + 1 + mentionQuery.query.length);
    const insert = `@${member.name} `;
    pickedMentionsRef.current.set(member.name, member.id);
    setInputContent((before + insert + after).slice(0, MAX_MESSAGE_LENGTH));
    setMentionQuery(null);
    const caret = before.length + insert.length;
    requestAnimationFrame(() => {
      messageInputRef.current?.focus();
      messageInputRef.current?.setSelectionRange(caret, caret);
    });
  };

  // Input handling with the "typing" indicator
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const val = e.target.value.slice(0, MAX_MESSAGE_LENGTH);
    setInputContent(val);

    // Slash command detection
    if (val.startsWith('/') && !val.includes(' ')) {
      setIsChannelSlashMenuOpen(true);
      setChannelSlashFilter(val.slice(1));
      setChannelSlashSelectedIndex(0);
    } else {
      setIsChannelSlashMenuOpen(false);
    }

    // Detect an "@start" mention right before the cursor
    setMentionQuery(mentionQueryAt(val, e.target.selectionStart ?? val.length));
    setMentionIndex(0);
    channelEmoticon.update(val, e.target.selectionStart ?? val.length);

    if (!activeChannel || !user) return;

    socket.emit('typing:start', { channelId: activeChannel.id });

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing:stop', { channelId: activeChannel.id });
    }, 2000);
  };

  // Arena: starts a challenge in the active channel (the card arrives through "message:new")
  const handleCreateArenaChallenge = () => {
    if (!activeChannel) return;
    socket.emit('arena:create', { channelId: activeChannel.id }, (res) => {
      if (!res?.ok)
        toast.error(
          res?.error || i18n.t('useChannelMessages.couldNotStartTheChallenge'),
          i18n.t('arenaChallengeCard.arena'),
        );
    });
  };

  const handleSelectChannelSlashCommand = (cmd: SlashCommandItem) => {
    if (cmd.id === 'arena') {
      setInputContent('');
      setIsChannelSlashMenuOpen(false);
      handleCreateArenaChallenge();
    } else if (cmd.id === 'self-destruct') {
      setInputContent('');
      setIsChannelSlashMenuOpen(false);
      setChannelSelfDestructDuration(10);
      messageInputRef.current?.focus();
    } else if (cmd.id === 'code') {
      setIsChannelSlashMenuOpen(false);
      setInputContent(CODE_BLOCK_TEMPLATE);
      requestAnimationFrame(() => {
        messageInputRef.current?.focus();
        messageInputRef.current?.setSelectionRange(CODE_BLOCK_CARET, CODE_BLOCK_CARET);
      });
    } else if (cmd.id === 'stealth') {
      setInputContent('');
      setIsChannelSlashMenuOpen(false);
      onOpenStealth();
    } else if (cmd.id === 'poll') {
      setInputContent('');
      setIsChannelSlashMenuOpen(false);
      // Like the "+" menu: no poll in self-destruct mode
      if (activeChannel && channelSelfDestructDuration === null) {
        onOpenPoll(activeChannel.id);
      }
    } else if (cmd.id === 'jam') {
      setInputContent('');
      setIsChannelSlashMenuOpen(false);
      onToggleJam();
    }
  };

  const handleRevealChannelMessage = (messageId: string) => {
    if (!activeChannel) return;
    socket.emit('message:reveal', { channelId: activeChannel.id, messageId });
    soundEffects.playAction();
  };

  // Send a message with an optional attachment
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputContent.trim() && !selectedFile) return;
    if (slowmodeRemaining > 0) return;

    // Must be signed in to post a message
    if (!user || !accessToken) {
      onAuthRequired();
      return;
    }

    if (inputContent.trim().length > MAX_MESSAGE_LENGTH) {
      toast.warning(
        i18n.t('useDirectMessages.theTransmissionIsLongerThan', { MAX_MESSAGE_LENGTH }),
        i18n.t('useDirectMessages.messageTooLong'),
      );
      return;
    }
    if (!ensureConnectedToSend()) return;

    const channelId = activeChannel ? activeChannel.id : 'global-demo';
    let attachments: MessageAttachmentInput[] = [];

    // Upload the attachment, if any
    if (selectedFile) {
      setIsUploading(true);
      try {
        const formData = new FormData();
        formData.append('file', selectedFile);

        const uploadRes = await fetchWithAuth(`${API_BASE_URL}/api/upload`, {
          method: 'POST',
          body: formData,
        });

        if (!uploadRes.ok) {
          const errData = await uploadRes.json();
          throw new Error(errData.error || i18n.t('useDirectMessages.fileUploadFailed'));
        }

        const uploadedAttachment = await uploadRes.json();
        attachments = [uploadedAttachment];
      } catch (err: any) {
        toast.error(
          err.message || i18n.t('useDirectMessages.couldNotSendTheFile'),
          i18n.t('useDirectMessages.transferFailed'),
        );
        setIsUploading(false);
        return;
      } finally {
        setIsUploading(false);
      }
    }

    // WebSocket emit with the most recent security token
    const currentToken = getAccessToken() || undefined;
    socket.emit('message:send', {
      channelId,
      content: encodeMentions(
        inputContent.trim(),
        pickedMentionsRef.current,
        mentionCandidates,
      ).slice(0, MAX_MESSAGE_LENGTH),
      attachments,
      token: currentToken,
      replyTo: replyTarget || undefined,
      selfDestruct: channelSelfDestructDuration
        ? { duration: channelSelfDestructDuration }
        : undefined,
    });

    startSlowmode(inputContent);
    if (activeChannel) {
      socket.emit('typing:stop', { channelId: activeChannel.id });
    }

    // Reset the field, the command and the file
    setInputContent('');
    setReplyTarget(null);
    setChannelSelfDestructDuration(null);
    setIsChannelSlashMenuOpen(false);
    setMentionQuery(null);
    pickedMentionsRef.current = new Map();
    removeSelectedFile();
    if (messageInputRef.current) {
      messageInputRef.current.style.height = 'auto';
    }
  };

  // Insert an emoji at the current cursor position in the input
  const handleSelectEmoji = (emoji: string) => {
    if (messageInputRef.current) {
      const input = messageInputRef.current;
      const start = input.selectionStart ?? inputContent.length;
      const end = input.selectionEnd ?? inputContent.length;
      const newText = (
        inputContent.substring(0, start) +
        emoji +
        inputContent.substring(end)
      ).slice(0, MAX_MESSAGE_LENGTH);
      setInputContent(newText);
      setTimeout(() => {
        input.focus({ preventScroll: true });
        const cursorPosition = Math.min(start + emoji.length, MAX_MESSAGE_LENGTH);
        input.setSelectionRange(cursorPosition, cursorPosition);
      }, 10);
    } else {
      setInputContent((prev) => (prev + emoji).slice(0, MAX_MESSAGE_LENGTH));
    }
  };

  // Send a GIPHY GIF right away
  const handleSelectGif = (gifUrl: string) => {
    if (!user || !accessToken) {
      onAuthRequired();
      return;
    }
    if (slowmodeRemaining > 0) return;
    if (!ensureConnectedToSend()) return;

    const channelId = activeChannel ? activeChannel.id : 'global-demo';
    const currentToken = getAccessToken() || undefined;

    startSlowmode(inputContent);
    socket.emit('message:send', {
      channelId,
      content: inputContent.trim().slice(0, MAX_MESSAGE_LENGTH),
      attachments: [
        {
          url: gifUrl,
          filename: 'giphy.gif',
          fileSize: 150000,
          mimeType: 'image/gif',
        },
      ],
      token: currentToken,
      replyTo: replyTarget || undefined,
    });

    setInputContent('');
    setReplyTarget(null);
    setIsEmojiPickerOpen(false);
    setTimeout(() => scrollToBottom(true), 30);
    setTimeout(() => scrollToBottom(true), 120);
    setTimeout(() => scrollToBottom(true), 300);
  };

  const handleEditChannelMessage = (msg: ChatMessage, content: string) => {
    socket.emit('message:edit', { channelId: msg.channelId, messageId: msg.id, content });
    stopEditing();
  };

  const handleTogglePin = (msg: ChatMessage) => {
    socket.emit('message:pin', {
      channelId: msg.channelId,
      messageId: msg.id,
      pinned: !msg.pinnedAt,
    });
  };

  const handleDeleteMessage = (messageId: string) => {
    if (!activeChannel) return;

    // Optimistic instant glitch trigger (no latency)
    setDissolvingMessageIds((prev) => new Set([...prev, messageId]));

    socket.emit('message:delete', {
      channelId: activeChannel.id,
      messageId,
    });

    setTimeout(() => {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      setDissolvingMessageIds((prev) => {
        const next = new Set(prev);
        next.delete(messageId);
        return next;
      });
    }, 360);
  };

  const handleToggleChannelReaction = (messageId: string, emoji: string) => {
    if (!activeChannel) return;
    addRecentEmoji(emoji);
    socket.emit('message:reaction', {
      channelId: activeChannel.id,
      messageId,
      emoji,
    });
  };

  // Vote on a poll in a channel
  const handleVoteChannelPoll = (
    messageId: string,
    optionIds: string | string[],
    clear?: boolean,
  ) => {
    if (!activeChannel || !user) return;
    const ids = Array.isArray(optionIds) ? optionIds : [optionIds];
    socket.emit('message:poll_vote', {
      messageId,
      channelId: activeChannel.id,
      optionIds: ids,
      clear,
    });
  };

  // Realtime events of the displayed channel
  useEffect(() => {
    const channelId = activeChannel ? activeChannel.id : 'global-demo';

    function onNewMessage(newMsg: ChatMessage) {
      if (newMsg.channelId === channelId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          return [...prev, newMsg];
        });
      }

      // Another channel (message sent right before leaving it): "channel:activity" already plays the sound
      if (newMsg.channelId === channelId && newMsg.authorId !== user?.id) {
        const isAppActiveAndFocused =
          typeof document !== 'undefined' && !document.hidden && document.hasFocus();
        const isFocusedOnThisChannel =
          isAppActiveAndFocused &&
          !isFriendsViewRef.current &&
          activeServerRef.current &&
          activeChannelRef.current?.id === newMsg.channelId;
        // Voice channel on screen but chat closed: the message is not visible
        const isClosedVoiceChat =
          activeChannelRef.current?.id === newMsg.channelId &&
          activeChannelRef.current?.type === 'VOICE' &&
          !isVoiceChatOpenRef.current;
        if (isClosedVoiceChat) setVoiceChatUnread((n) => n + 1);

        // Play the message received sound ("new_message.mp3"):
        // The sound plays even when the app is focused (unless that exact conversation is open)
        if (!isFocusedOnThisChannel || isClosedVoiceChat) {
          soundEffects.playNewMessage();
        }
      }
    }

    function onMessageDeleted(data: { channelId: string; messageId: string }) {
      if (data.channelId === channelId) {
        setDissolvingMessageIds((prev) => new Set([...prev, data.messageId]));
        setTimeout(() => {
          setMessages((prev) => prev.filter((m) => m.id !== data.messageId));
          setDissolvingMessageIds((prev) => {
            const next = new Set(prev);
            next.delete(data.messageId);
            return next;
          });
        }, 360);
      }
    }

    function onMessageRevealed(data: {
      channelId: string;
      messageId: string;
      selfDestruct: SelfDestructData;
      content?: string;
      attachments?: MessageAttachment[];
    }) {
      if (data.channelId === channelId) {
        // The content only arrives on decryption (the author only gets their reader count)
        const revealed =
          data.content !== undefined
            ? { content: data.content, attachments: data.attachments ?? [] }
            : {};
        setMessages((prev) =>
          prev.map((m) =>
            m.id === data.messageId ? { ...m, ...revealed, selfDestruct: data.selfDestruct } : m,
          ),
        );
      }
    }

    function onMessageEdited(data: {
      messageId: string;
      content: string;
      mentions: string[];
      updatedAt: string;
    }) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === data.messageId
            ? { ...m, content: data.content, mentions: data.mentions, updatedAt: data.updatedAt }
            : m,
        ),
      );
    }

    function onMessagePinned(data: { messageId: string; pinnedAt: string | null }) {
      setMessages((prev) =>
        prev.map((m) => (m.id === data.messageId ? { ...m, pinnedAt: data.pinnedAt } : m)),
      );
    }

    function onMessageReaction(data: { messageId: string; reactions: MessageReaction[] }) {
      setMessages((prev) =>
        prev.map((m) => (m.id === data.messageId ? { ...m, reactions: data.reactions } : m)),
      );
    }

    function onPollUpdate(data: {
      messageId: string;
      channelId?: string;
      recipientId?: string;
      poll: PollData;
    }) {
      setMessages((prev) =>
        prev.map((msg) => (msg.id === data.messageId ? { ...msg, poll: data.poll } : msg)),
      );
      setDmMessages((prev) => {
        const next = { ...prev };
        for (const [key, list] of Object.entries(next)) {
          next[key] = list.map((dm) =>
            dm.id === data.messageId ? { ...dm, poll: data.poll } : dm,
          );
        }
        return next;
      });
    }

    function onArenaUpdate(data: { messageId: string; channelId: string; arena: ArenaMatch }) {
      setMessages((prev) =>
        prev.map((msg) => (msg.id === data.messageId ? { ...msg, arena: data.arena } : msg)),
      );
    }

    function onTypingUpdate(data: {
      channelId: string;
      userId: string;
      username: string;
      isTyping: boolean;
    }) {
      if (data.channelId !== channelId || data.userId === user?.id) return;
      if (typingClearRef.current) clearTimeout(typingClearRef.current);
      if (data.isTyping) {
        typingUserRef.current = data.userId;
        setTypingAuthor(data.username);
        // No news for a while (closed app, lost connection): the indicator goes away on its own
        typingClearRef.current = setTimeout(() => setTypingAuthor(null), TYPING_EXPIRY_MS);
      } else if (typingUserRef.current === data.userId) {
        setTypingAuthor(null);
      }
    }

    socket.on('message:new', onNewMessage);
    socket.on('message:deleted', onMessageDeleted);
    socket.on('message:revealed', onMessageRevealed);
    socket.on('message:reaction', onMessageReaction);
    socket.on('message:edited', onMessageEdited);
    socket.on('message:pinned', onMessagePinned);
    socket.on('message:poll_update', onPollUpdate);
    socket.on('message:arena_update', onArenaUpdate);
    socket.on('typing:update', onTypingUpdate);

    // A new channel starts without anyone typing
    setTypingAuthor(null);

    return () => {
      if (typingClearRef.current) clearTimeout(typingClearRef.current);
      socket.off('message:new', onNewMessage);
      socket.off('message:deleted', onMessageDeleted);
      socket.off('message:revealed', onMessageRevealed);
      socket.off('message:reaction', onMessageReaction);
      socket.off('message:edited', onMessageEdited);
      socket.off('message:pinned', onMessagePinned);
      socket.off('message:poll_update', onPollUpdate);
      socket.off('message:arena_update', onArenaUpdate);
      socket.off('typing:update', onTypingUpdate);
    };
    // Refs and state setters are stable: only the channel and the account matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChannel?.id, user?.id]);

  return {
    slowmodeRemaining,
    messages,
    setMessages,
    isLoadingMessages,
    typingAuthor,
    channelHistory,
    setChannelHistory,
    fetchChannelMessages,
    inputContent,
    replyTarget,
    setReplyTarget,
    messageInputRef,
    fileInputRef,
    selectedFile,
    filePreviewUrl,
    isUploading,
    isEmojiPickerOpen,
    setIsEmojiPickerOpen,
    emojiPickerTab,
    setEmojiPickerTab,
    isChannelPlusMenuOpen,
    setIsChannelPlusMenuOpen,
    channelPlusMenuRef,
    channelSelfDestructDuration,
    setChannelSelfDestructDuration,
    isChannelSlashMenuOpen,
    setIsChannelSlashMenuOpen,
    channelSlashFilter,
    channelSlashSelectedIndex,
    setChannelSlashSelectedIndex,
    filteredChannelCommands,
    mentionQuery,
    setMentionQuery,
    mentionIndex,
    setMentionIndex,
    filteredMentions,
    inputMentions,
    mentionBackdropRef,
    channelEmoticon,
    handleFileSelect,
    removeSelectedFile,
    mentionInChannel,
    handleSelectMention,
    handleInputChange,
    handleCreateArenaChallenge,
    handleSelectChannelSlashCommand,
    handleRevealChannelMessage,
    handleSendMessage,
    handleSelectEmoji,
    handleSelectGif,
    handleEditChannelMessage,
    handleTogglePin,
    handleDeleteMessage,
    handleToggleChannelReaction,
    handleVoteChannelPoll,
  };
}
