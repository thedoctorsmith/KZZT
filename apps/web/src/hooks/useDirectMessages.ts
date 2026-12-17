import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_MESSAGE_LENGTH,
  type DirectMessage,
  type FriendUser,
  type MessageAttachment,
  type MessageAttachmentInput,
  type MessageReaction,
  type MessageReplyTo,
  type SelfDestructData,
} from '@kzzt/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fetchWithAuth } from '../lib/api';
import { CODE_BLOCK_CARET, CODE_BLOCK_TEMPLATE } from '../lib/codeBlock';
import { getScopedKey, STORAGE_CACHED_DM_MESSAGES_KEY } from '../lib/navStorage';
import { sessionCache } from '../lib/sessionCache';
import { socket } from '../lib/socket';
import { soundEffects } from '../lib/soundEffects';
import type { PickerTab } from '../components/ComposerPickerButtons';
import { AVAILABLE_COMMANDS, type SlashCommandItem } from '../components/SlashCommandMenu';
import { useAutoGrowTextarea } from './useAutoGrowTextarea';
import { useEmoticonSuggestion } from './useEmoticonSuggestion';
import { useTranslation } from 'react-i18next';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

interface DirectMessagesOptions {
  selectedDmFriend: FriendUser | null;
  selectedDmFriendRef: React.MutableRefObject<FriendUser | null>;
  activeServerRef: React.MutableRefObject<unknown>;
  isFriendsViewRef: React.MutableRefObject<boolean>;
  /** The write permission is checked again when these change */
  friendsList: unknown[];
  blockedIds: Set<string>;
  setDissolvingMessageIds: SetState<Set<string>>;
  setDeletedContactIds: SetState<Set<string>>;
  setUnreadDms: SetState<Record<string, number>>;
  setRecentDmSenders: SetState<Record<string, FriendUser>>;
  addRecentEmoji: (emoji: string) => void;
  ensureConnectedToSend: () => boolean;
  scrollToBottom: (force: boolean) => void;
  stopEditing: () => void;
  loadFriendsList: () => void;
  // Slash commands handled outside private messages
  onOpenStealth: () => void;
  onOpenPoll: (recipientId: string) => void;
  onToggleJam: () => void;
}

/**
 * Private messages: history of each conversation, realtime events ("dm:*"), the input area
 * and the actions on a message. Friends, presence and the conversation list stay in App.
 */
export function useDirectMessages({
  selectedDmFriend,
  selectedDmFriendRef,
  activeServerRef,
  isFriendsViewRef,
  friendsList,
  blockedIds,
  setDissolvingMessageIds,
  setDeletedContactIds,
  setUnreadDms,
  setRecentDmSenders,
  addRecentEmoji,
  ensureConnectedToSend,
  scrollToBottom,
  stopEditing,
  loadFriendsList,
  onOpenStealth,
  onOpenPoll,
  onToggleJam,
}: DirectMessagesOptions) {
  const { t } = useTranslation();
  const { user, accessToken } = useAuth();
  const { toast } = useToast();

  // Private messages (DMs)
  const [dmMessages, setDmMessages] = useState<Record<string, DirectMessage[]>>(() => {
    try {
      const raw = sessionCache.getItem(getScopedKey(STORAGE_CACHED_DM_MESSAGES_KEY, user?.id));
      if (raw) return JSON.parse(raw);
    } catch {}
    return {};
  });

  useEffect(() => {
    if (!user?.id) return;
    try {
      const trimmed: Record<string, DirectMessage[]> = {};
      for (const [key, list] of Object.entries(dmMessages)) {
        trimmed[key] = list.slice(-50);
      }
      sessionCache.setItem(
        getScopedKey(STORAGE_CACHED_DM_MESSAGES_KEY, user.id),
        JSON.stringify(trimmed),
      );
    } catch {}
  }, [dmMessages, user?.id]);

  // Another account: its own cached conversations
  const prevUserIdRef = useRef<string | null>(user?.id || null);
  useEffect(() => {
    const currentId = user?.id || null;
    if (prevUserIdRef.current === currentId) return;
    prevUserIdRef.current = currentId;
    if (currentId) {
      try {
        const rawDms = sessionCache.getItem(
          getScopedKey(STORAGE_CACHED_DM_MESSAGES_KEY, currentId),
        );
        setDmMessages(rawDms ? JSON.parse(rawDms) : {});
      } catch {
        setDmMessages({});
      }
    } else {
      setDmMessages({});
    }
  }, [user?.id]);

  // Older pages (scrolled through by useOlderMessages)
  const [dmHasMore, setDmHasMore] = useState<Record<string, boolean>>({});
  // Contacts whose older pages were loaded: a reload keeps them instead of replacing everything
  const dmOlderLoadedRef = useRef<Set<string>>(new Set());

  const [dmReplyTarget, setDmReplyTarget] = useState<MessageReplyTo | null>(null);
  const [isDmPlusMenuOpen, setIsDmPlusMenuOpen] = useState(false);
  const dmPlusMenuRef = useRef<HTMLDivElement>(null);
  const [dmInputContent, setDmInputContent] = useState('');
  // Permission to write to the selected contact (confirmed friends or shared server): null until known
  const [dmPermission, setDmPermission] = useState<{
    friendId: string;
    canMessage: boolean;
    friendshipStatus: 'PENDING' | 'ACCEPTED' | 'BLOCKED' | null;
    blockedByMe?: boolean;
    friendsOnly?: 'me' | 'them';
  } | null>(null);
  const [isSendingDmFriendRequest, setIsSendingDmFriendRequest] = useState(false);
  const [dmSelectedFile, setDmSelectedFile] = useState<File | null>(null);
  const [dmFilePreviewUrl, setDmFilePreviewUrl] = useState<string | null>(null);
  const [isDmUploading, setIsDmUploading] = useState(false);
  const [isDmEmojiPickerOpen, setIsDmEmojiPickerOpen] = useState(false);
  const [dmEmojiPickerTab, setDmEmojiPickerTab] = useState<PickerTab>('emoji');
  const [isDmTyping, setIsDmTyping] = useState<Record<string, boolean>>({});
  const [isLoadingDmMessages, setIsLoadingDmMessages] = useState(false);
  const [dmSelfDestructDuration, setDmSelfDestructDuration] = useState<number | null>(null);
  const [isDmSlashMenuOpen, setIsDmSlashMenuOpen] = useState(false);
  const [dmSlashFilter, setDmSlashFilter] = useState('');
  const [dmSlashSelectedIndex, setDmSlashSelectedIndex] = useState(0);
  const dmFileInputRef = useRef<HTMLInputElement>(null);
  const dmMessageInputRef = useRef<HTMLTextAreaElement>(null);
  const dmEmoticon = useEmoticonSuggestion(dmMessageInputRef, dmInputContent, setDmInputContent);
  // Automatically adjust the height of the field (multi-line)
  useAutoGrowTextarea(dmMessageInputRef, dmInputContent);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dmPlusMenuRef.current && !dmPlusMenuRef.current.contains(e.target as Node)) {
        setIsDmPlusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredDmCommands = useMemo(() => {
    const cleanFilter = dmSlashFilter.toLowerCase().trim();
    return AVAILABLE_COMMANDS.filter(
      (cmd) =>
        !cmd.channelOnly &&
        (cmd.name.toLowerCase().includes(cleanFilter) ||
          cmd.label.toLowerCase().includes(cleanFilter) ||
          cmd.description.toLowerCase().trim().includes(cleanFilter)),
    );
  }, [dmSlashFilter]);

  // Checks whether we can write to the selected contact; checked again when the friend list changes
  const loadDmPermission = useCallback(async (friendId: string) => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/${friendId}/dm-permission`);
      if (res.ok) {
        const data = await res.json();
        setDmPermission({
          friendId,
          canMessage: Boolean(data.canMessage),
          friendshipStatus: data.friendshipStatus ?? null,
          blockedByMe: Boolean(data.blockedByMe),
          friendsOnly: data.friendsOnly,
        });
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (selectedDmFriend?.id && accessToken) {
      loadDmPermission(selectedDmFriend.id);
    }
  }, [selectedDmFriend?.id, accessToken, friendsList, blockedIds, loadDmPermission]);

  const handleSendDmFriendRequest = async () => {
    if (!selectedDmFriend || isSendingDmFriendRequest) return;
    setIsSendingDmFriendRequest(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: selectedDmFriend.username }),
      });
      if (res.ok) {
        toast.success(
          t('app.friendRequestSentTo', { username: selectedDmFriend.username }),
          t('app.networkFriends'),
        );
        loadFriendsList();
        loadDmPermission(selectedDmFriend.id);
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(
          data.error || t('useDirectMessages.couldNotSendTheRequest'),
          t('app.networkError'),
        );
      }
    } catch (err: any) {
      toast.error(
        err.message || t('memberProfileModal.couldNotSendTheRequest'),
        t('app.networkError'),
      );
    } finally {
      setIsSendingDmFriendRequest(false);
    }
  };

  // Fetch private messages from the API
  const fetchDmMessages = useCallback(
    async (friendId: string) => {
      if (!friendId) return;
      setDmMessages((current) => {
        if (!current[friendId] || current[friendId].length === 0) {
          setIsLoadingDmMessages(true);
        }
        return current;
      });
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/${friendId}/messages`);
        if (res.ok) {
          const data: { messages: DirectMessage[]; hasMore: boolean; userExists: boolean } =
            await res.json();
          if (data.userExists === false) {
            setDeletedContactIds((prev) => new Set([...prev, friendId]));
          }
          const fresh = data.messages || [];
          const keepOlder = dmOlderLoadedRef.current.has(friendId) && fresh.length > 0;
          setDmMessages((prev) => {
            if (!keepOlder) return { ...prev, [friendId]: fresh };
            // Keep the older pages already loaded while scrolling up the conversation
            const firstFreshMs = new Date(fresh[0]!.createdAt).getTime();
            const older = (prev[friendId] || []).filter(
              (m) => new Date(m.createdAt).getTime() < firstFreshMs,
            );
            return { ...prev, [friendId]: [...older, ...fresh] };
          });
          if (!keepOlder) {
            dmOlderLoadedRef.current.delete(friendId);
            setDmHasMore((prev) => ({ ...prev, [friendId]: data.hasMore }));
          }
        }
      } catch (e) {
        console.warn('Erreur chargement DMs :', e);
      } finally {
        setIsLoadingDmMessages(false);
      }
    },
    [setDeletedContactIds],
  );

  // Automatically load the active conversation's messages
  useEffect(() => {
    if (selectedDmFriend?.id && user) {
      fetchDmMessages(selectedDmFriend.id);
    }
  }, [selectedDmFriend?.id, user?.id, fetchDmMessages]);

  // File selected in a private message (DM)
  const handleDmFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      toast.warning(
        t('useDirectMessages.theFileIsTooLarge'),
        t('useDirectMessages.fileLimitExceeded'),
      );
      return;
    }

    setDmSelectedFile(file);
    if (file.type.startsWith('image/')) {
      setDmFilePreviewUrl(URL.createObjectURL(file));
    } else {
      setDmFilePreviewUrl(null);
    }
  };

  const removeSelectedDmFile = () => {
    setDmSelectedFile(null);
    if (dmFilePreviewUrl) {
      URL.revokeObjectURL(dmFilePreviewUrl);
      setDmFilePreviewUrl(null);
    }
    if (dmFileInputRef.current) {
      dmFileInputRef.current.value = '';
    }
  };

  const handleSelectDmEmoji = (emoji: string) => {
    if (dmMessageInputRef.current) {
      const input = dmMessageInputRef.current;
      const start = input.selectionStart ?? dmInputContent.length;
      const end = input.selectionEnd ?? dmInputContent.length;
      const newText = (
        dmInputContent.substring(0, start) +
        emoji +
        dmInputContent.substring(end)
      ).slice(0, MAX_MESSAGE_LENGTH);
      setDmInputContent(newText);
      setTimeout(() => {
        input.focus({ preventScroll: true });
        const cursorPosition = Math.min(start + emoji.length, MAX_MESSAGE_LENGTH);
        input.setSelectionRange(cursorPosition, cursorPosition);
      }, 10);
    } else {
      setDmInputContent((prev) => (prev + emoji).slice(0, MAX_MESSAGE_LENGTH));
    }
  };

  const handleSelectDmGif = (gifUrl: string) => {
    if (!selectedDmFriend || !user) return;

    socket.emit('dm:send', {
      recipientId: selectedDmFriend.id,
      content: dmInputContent.trim().slice(0, MAX_MESSAGE_LENGTH),
      attachments: [
        {
          url: gifUrl,
          filename: 'giphy.gif',
          fileSize: 150000,
          mimeType: 'image/gif',
        },
      ],
      replyTo: dmReplyTarget || undefined,
    });

    setDmInputContent('');
    setDmReplyTarget(null);
    setIsDmEmojiPickerOpen(false);
    setTimeout(() => scrollToBottom(true), 30);
    setTimeout(() => scrollToBottom(true), 120);
    setTimeout(() => scrollToBottom(true), 300);
  };

  // Send a private message over WebSocket
  const handleSendDirectMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedDmFriend || (!dmInputContent.trim() && !dmSelectedFile) || !user) return;
    if (!ensureConnectedToSend()) return;

    if (dmInputContent.trim().length > MAX_MESSAGE_LENGTH) {
      toast.warning(
        t('useDirectMessages.theTransmissionIsLongerThan', { MAX_MESSAGE_LENGTH }),
        t('useDirectMessages.messageTooLong'),
      );
      return;
    }

    let attachments: MessageAttachmentInput[] = [];

    if (dmSelectedFile) {
      setIsDmUploading(true);
      try {
        const formData = new FormData();
        formData.append('file', dmSelectedFile);

        const uploadRes = await fetchWithAuth(`${API_BASE_URL}/api/upload`, {
          method: 'POST',
          body: formData,
        });

        if (!uploadRes.ok) {
          const errData = await uploadRes.json();
          throw new Error(errData.error || t('useDirectMessages.fileUploadFailed'));
        }

        const uploadedAttachment = await uploadRes.json();
        attachments = [uploadedAttachment];
      } catch (err: any) {
        toast.error(
          err.message || t('useDirectMessages.couldNotSendTheFile'),
          t('useDirectMessages.transferFailed'),
        );
        setIsDmUploading(false);
        return;
      } finally {
        setIsDmUploading(false);
      }
    }

    socket.emit('dm:send', {
      recipientId: selectedDmFriend.id,
      content: dmInputContent.trim().slice(0, MAX_MESSAGE_LENGTH),
      attachments,
      replyTo: dmReplyTarget || undefined,
      selfDestruct: dmSelfDestructDuration ? { duration: dmSelfDestructDuration } : undefined,
    });

    setDmInputContent('');
    setDmReplyTarget(null);
    setDmSelfDestructDuration(null);
    setIsDmSlashMenuOpen(false);
    removeSelectedDmFile();
    if (dmMessageInputRef.current) {
      dmMessageInputRef.current.style.height = 'auto';
    }
    socket.emit('dm:typing', { recipientId: selectedDmFriend.id, isTyping: false });
  };

  // Vote on a poll in a private message
  const handleVoteDmPoll = (messageId: string, optionIds: string | string[], clear?: boolean) => {
    if (!selectedDmFriend || !user) return;
    const ids = Array.isArray(optionIds) ? optionIds : [optionIds];
    socket.emit('message:poll_vote', {
      messageId,
      recipientId: selectedDmFriend.id,
      optionIds: ids,
      clear,
    });
  };

  const handleDmInputChange = (val: string) => {
    const clampedVal = val.slice(0, MAX_MESSAGE_LENGTH);
    setDmInputContent(clampedVal);

    if (clampedVal.startsWith('/') && !clampedVal.includes(' ')) {
      setIsDmSlashMenuOpen(true);
      setDmSlashFilter(clampedVal.slice(1));
      setDmSlashSelectedIndex(0);
    } else {
      setIsDmSlashMenuOpen(false);
    }

    if (selectedDmFriend) {
      socket.emit('dm:typing', {
        recipientId: selectedDmFriend.id,
        isTyping: clampedVal.length > 0,
      });
    }
  };

  const handleSelectDmSlashCommand = (cmd: SlashCommandItem) => {
    if (cmd.id === 'self-destruct') {
      setDmInputContent('');
      setIsDmSlashMenuOpen(false);
      setDmSelfDestructDuration(10);
      dmMessageInputRef.current?.focus();
    } else if (cmd.id === 'code') {
      setIsDmSlashMenuOpen(false);
      setDmInputContent(CODE_BLOCK_TEMPLATE);
      requestAnimationFrame(() => {
        dmMessageInputRef.current?.focus();
        dmMessageInputRef.current?.setSelectionRange(CODE_BLOCK_CARET, CODE_BLOCK_CARET);
      });
    } else if (cmd.id === 'stealth') {
      setDmInputContent('');
      setIsDmSlashMenuOpen(false);
      onOpenStealth();
    } else if (cmd.id === 'poll') {
      setDmInputContent('');
      setIsDmSlashMenuOpen(false);
      // Like the "+" menu: no poll in self-destruct mode
      if (selectedDmFriend && dmSelfDestructDuration === null) {
        onOpenPoll(selectedDmFriend.id);
      }
    } else if (cmd.id === 'jam') {
      setDmInputContent('');
      setIsDmSlashMenuOpen(false);
      onToggleJam();
    }
  };

  const handleRevealDmMessage = (messageId: string) => {
    if (!selectedDmFriend) return;
    socket.emit('dm:reveal', { recipientId: selectedDmFriend.id, messageId });
    soundEffects.playAction();
  };

  const handleEditDmMessage = (msg: DirectMessage, content: string) => {
    socket.emit('dm:edit', { messageId: msg.id, recipientId: msg.recipientId, content });
    stopEditing();
  };

  const handleToggleDmReaction = (messageId: string, emoji: string) => {
    if (!selectedDmFriend) return;
    addRecentEmoji(emoji);
    socket.emit('dm:reaction', {
      recipientId: selectedDmFriend.id,
      messageId,
      emoji,
    });
  };

  const handleDeleteDmMessage = (messageId: string) => {
    if (!selectedDmFriend) return;

    // Optimistic instant glitch trigger (no latency)
    setDissolvingMessageIds((prev) => new Set([...prev, messageId]));

    socket.emit('dm:delete', {
      recipientId: selectedDmFriend.id,
      messageId,
    });

    setTimeout(() => {
      setDmMessages((prev) => {
        const next = { ...prev };
        for (const [key, list] of Object.entries(next)) {
          next[key] = list.filter((m) => m.id !== messageId);
        }
        return next;
      });
      setDissolvingMessageIds((prev) => {
        const next = new Set(prev);
        next.delete(messageId);
        return next;
      });
    }, 360);
  };

  // Listen to realtime private message (DM) events
  useEffect(() => {
    const dmTypingClear = new Map<string, ReturnType<typeof setTimeout>>();
    function onNewDirectMessage(msg: DirectMessage) {
      const otherUserId = msg.senderId === user?.id ? msg.recipientId : msg.senderId;

      setDmMessages((prev) => {
        const list = prev[otherUserId] || [];
        if (list.some((m) => m.id === msg.id)) return prev;
        return {
          ...prev,
          [otherUserId]: [...list, msg],
        };
      });

      // The message was received from a contact (we are the recipient). Call row: only
      // a missed call counts as unread, with no message sound (the ringing just stopped)
      if (msg.senderId !== user?.id && (!msg.callEvent || msg.callEvent.outcome === 'missed')) {
        const isAppActiveAndFocused =
          typeof document !== 'undefined' && !document.hidden && document.hasFocus();
        const isFocusedOnThisDm =
          isAppActiveAndFocused &&
          !activeServerRef.current &&
          !isFriendsViewRef.current &&
          selectedDmFriendRef.current?.id === msg.senderId;

        // Play the message received sound ("new_message.mp3"):
        // The sound plays even when the app is focused (unless the sender's conversation is the one open)
        if (!isFocusedOnThisDm && !msg.callEvent) {
          soundEffects.playNewMessage();
        }

        // Discreet visual notification if the contact's conversation is not active
        if (!selectedDmFriendRef.current || selectedDmFriendRef.current.id !== msg.senderId) {
          setUnreadDms((prev) => ({
            ...prev,
            [msg.senderId]: (prev[msg.senderId] || 0) + 1,
          }));

          setRecentDmSenders((prev) => ({
            ...prev,
            [msg.sender.id]: {
              id: msg.sender.id,
              username: msg.sender.username,
              discriminator: msg.sender.discriminator,
              avatarUrl: msg.sender.avatarUrl,
              status: 'ONLINE',
            },
          }));
        } else {
          // If the conversation with this friend is already on screen, mark it as read right away
          fetchWithAuth(`${API_BASE_URL}/api/friends/${msg.senderId}/read`, {
            method: 'PUT',
          }).catch(() => {});
        }
      }
    }

    function onDmTyping({ senderId, isTyping }: { senderId: string; isTyping: boolean }) {
      setIsDmTyping((prev) => ({ ...prev, [senderId]: isTyping }));
      // No news for a while (stopped typing, closed app): the indicator goes away on its own
      clearTimeout(dmTypingClear.get(senderId));
      if (isTyping) {
        dmTypingClear.set(
          senderId,
          setTimeout(() => setIsDmTyping((prev) => ({ ...prev, [senderId]: false })), 6000),
        );
      }
    }

    function onDmReaction(data: { messageId: string; reactions: MessageReaction[] }) {
      setDmMessages((prev) => {
        const next = { ...prev };
        for (const [key, list] of Object.entries(next)) {
          next[key] = list.map((m) =>
            m.id === data.messageId ? { ...m, reactions: data.reactions } : m,
          );
        }
        return next;
      });
    }

    function onDmEdited(data: { messageId: string; content: string; updatedAt: string }) {
      setDmMessages((prev) => {
        const next = { ...prev };
        for (const [key, list] of Object.entries(next)) {
          next[key] = list.map((m) =>
            m.id === data.messageId
              ? { ...m, content: data.content, updatedAt: data.updatedAt }
              : m,
          );
        }
        return next;
      });
    }

    function onDmDeleted(data: { messageId: string }) {
      setDissolvingMessageIds((prev) => new Set([...prev, data.messageId]));
      setTimeout(() => {
        setDmMessages((prev) => {
          const next = { ...prev };
          for (const [key, list] of Object.entries(next)) {
            next[key] = list.filter((m) => m.id !== data.messageId);
          }
          return next;
        });
        setDissolvingMessageIds((prev) => {
          const next = new Set(prev);
          next.delete(data.messageId);
          return next;
        });
      }, 360);
    }

    function onDmRevealed(data: {
      messageId: string;
      selfDestruct: SelfDestructData;
      content?: string;
      attachments?: MessageAttachment[];
    }) {
      const revealed =
        data.content !== undefined
          ? { content: data.content, attachments: data.attachments ?? [] }
          : {};
      setDmMessages((prev) => {
        const next = { ...prev };
        for (const [key, list] of Object.entries(next)) {
          next[key] = list.map((m) =>
            m.id === data.messageId ? { ...m, ...revealed, selfDestruct: data.selfDestruct } : m,
          );
        }
        return next;
      });
    }

    socket.on('dm:new', onNewDirectMessage);
    socket.on('dm:typing', onDmTyping);
    socket.on('dm:reaction', onDmReaction);
    socket.on('dm:deleted', onDmDeleted);
    socket.on('dm:edited', onDmEdited);
    socket.on('dm:revealed', onDmRevealed);

    return () => {
      dmTypingClear.forEach(clearTimeout);
      socket.off('dm:new', onNewDirectMessage);
      socket.off('dm:typing', onDmTyping);
      socket.off('dm:reaction', onDmReaction);
      socket.off('dm:deleted', onDmDeleted);
      socket.off('dm:edited', onDmEdited);
      socket.off('dm:revealed', onDmRevealed);
    };
    // Refs and state setters are stable: only the account matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  return {
    dmMessages,
    setDmMessages,
    dmHasMore,
    setDmHasMore,
    dmOlderLoadedRef,
    isLoadingDmMessages,
    isDmTyping,
    dmPermission,
    isSendingDmFriendRequest,
    handleSendDmFriendRequest,
    dmReplyTarget,
    setDmReplyTarget,
    dmMessageInputRef,
    dmFileInputRef,
    dmPlusMenuRef,
    isDmPlusMenuOpen,
    setIsDmPlusMenuOpen,
    dmInputContent,
    dmSelectedFile,
    dmFilePreviewUrl,
    isDmUploading,
    isDmEmojiPickerOpen,
    setIsDmEmojiPickerOpen,
    dmEmojiPickerTab,
    setDmEmojiPickerTab,
    dmSelfDestructDuration,
    setDmSelfDestructDuration,
    isDmSlashMenuOpen,
    setIsDmSlashMenuOpen,
    dmSlashFilter,
    dmSlashSelectedIndex,
    setDmSlashSelectedIndex,
    filteredDmCommands,
    dmEmoticon,
    handleDmFileSelect,
    removeSelectedDmFile,
    handleSelectDmEmoji,
    handleSelectDmGif,
    handleSendDirectMessage,
    handleVoteDmPoll,
    handleDmInputChange,
    handleSelectDmSlashCommand,
    handleRevealDmMessage,
    handleEditDmMessage,
    handleToggleDmReaction,
    handleDeleteDmMessage,
  };
}
