import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Channel, ChatMessage, DirectMessage, FriendUser, MessageReplyTo } from '@kzzt/shared';
import type { PrependAnchor } from './useOlderMessages';

interface ChatScrollOptions {
  userId: string | undefined;
  isFriendsView: boolean;
  activeChannel: Channel | null;
  selectedDmFriend: FriendUser | null;
  messages: ChatMessage[];
  dmMessages: Record<string, DirectMessage[]>;
  messagesContainerRef: React.RefObject<HTMLDivElement | null>;
  messagesEndRef: React.RefObject<HTMLDivElement | null>;
  dmContainerRef: React.RefObject<HTMLDivElement | null>;
  dmEndRef: React.RefObject<HTMLDivElement | null>;
  isCurrentDiscussionJammed: boolean;
  replyTarget: MessageReplyTo | null;
  dmReplyTarget: MessageReplyTo | null;
  prependAnchorRef: React.MutableRefObject<PrependAnchor | null>;
}

/**
 * Automatic chat scrolling (channels and private messages): land at the bottom when opening,
 * follow new messages, compensate for scrambling, previews and the Reply block.
 */
export function useChatScroll({
  userId,
  isFriendsView,
  activeChannel,
  selectedDmFriend,
  messages,
  dmMessages,
  messagesContainerRef,
  messagesEndRef,
  dmContainerRef,
  dmEndRef,
  isCurrentDiscussionJammed,
  replyTarget,
  dmReplyTarget,
  prependAnchorRef,
}: ChatScrollOptions) {
  // Reliable, precise scroll to the bottom of the conversation
  const scrollToBottomChannel = (smooth = true) => {
    if (messagesContainerRef.current) {
      if (smooth) {
        messagesContainerRef.current.scrollTo({
          top: messagesContainerRef.current.scrollHeight,
          behavior: 'smooth',
        });
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else {
        messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
      }
    }
  };

  const scrollToBottomDm = (smooth = true) => {
    if (dmContainerRef.current) {
      if (smooth) {
        dmContainerRef.current.scrollTo({
          top: dmContainerRef.current.scrollHeight,
          behavior: 'smooth',
        });
        dmEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else {
        dmContainerRef.current.scrollTop = dmContainerRef.current.scrollHeight;
      }
    }
  };

  // Automatic scroll to the bottom of the active conversation (channels and DMs)
  const scrollToBottomActiveDiscussion = useCallback(
    (smooth = true) => {
      const doScroll = () => {
        if (selectedDmFriend) {
          scrollToBottomDm(smooth);
        } else if (activeChannel) {
          scrollToBottomChannel(smooth);
        }
      };
      doScroll();
      setTimeout(doScroll, 40);
      setTimeout(doScroll, 120);
      setTimeout(doScroll, 280);
    },
    [selectedDmFriend, activeChannel],
  );

  // "Nouveaux messages" button: someone else's message arrived while reading further up
  const [newMessagesBelow, setNewMessagesBelow] = useState(false);
  // Is the reader at the bottom? Content that grows afterwards (preview, image) only brings them back down in that case.
  const stickToBottomRef = useRef(true);
  useEffect(() => {
    setNewMessagesBelow(false);
    stickToBottomRef.current = true;
  }, [activeChannel?.id, selectedDmFriend?.id, isFriendsView]);
  // Scrolling back down by hand hides the button
  useEffect(() => {
    const el = selectedDmFriend ? dmContainerRef.current : messagesContainerRef.current;
    if (!el) return;
    let lastTop = el.scrollTop;
    const onScroll = () => {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      // Only an upward scroll (the reader) unsticks from the bottom; an animated scroll down does not
      if (distance < 150) stickToBottomRef.current = true;
      else if (el.scrollTop < lastTop) stickToBottomRef.current = false;
      lastTop = el.scrollTop;
      if (distance < 80) setNewMessagesBelow(false);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [activeChannel?.id, selectedDmFriend?.id, isFriendsView]);
  const jumpToNewMessages = useCallback(() => {
    setNewMessagesBelow(false);
    scrollToBottomActiveDiscussion(true);
  }, [scrollToBottomActiveDiscussion]);

  // Automatic scroll to the bottom when the scrambling protocol is turned on or off (line compensation)
  const prevJammedRef = useRef<boolean>(isCurrentDiscussionJammed);
  useEffect(() => {
    if (prevJammedRef.current !== isCurrentDiscussionJammed) {
      prevJammedRef.current = isCurrentDiscussionJammed;
      scrollToBottomActiveDiscussion(true);
    }
  }, [isCurrentDiscussionJammed, scrollToBottomActiveDiscussion]);

  // A rich preview or a thumbnail just loaded: stay stuck to the bottom, only if we were there
  useEffect(() => {
    const handleScrollEvent = (e: Event) => {
      if (!stickToBottomRef.current) return;
      const custom = e as CustomEvent<{ smooth?: boolean }>;
      scrollToBottomActiveDiscussion(custom.detail?.smooth ?? false);
    };
    window.addEventListener('chat:scroll-to-bottom', handleScrollEvent);
    return () => {
      window.removeEventListener('chat:scroll-to-bottom', handleScrollEvent);
    };
  }, [scrollToBottomActiveDiscussion]);

  // --- Salons ---
  const prevChannelIdRef = useRef<string | null>(null);
  const prevChannelMessagesCountRef = useRef<number>(0);
  const isInitialChannelLoadRef = useRef<boolean>(true);

  // Jump to the bottom as soon as the DOM renders when switching channel or view
  useLayoutEffect(() => {
    if (!isFriendsView && !selectedDmFriend && activeChannel?.id && messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [isFriendsView, selectedDmFriend, activeChannel?.id]);

  // Reset the initial loading flag and make sure we are at the bottom without animation
  useEffect(() => {
    if (!isFriendsView && !selectedDmFriend && activeChannel?.id) {
      isInitialChannelLoadRef.current = true;
      prevChannelIdRef.current = activeChannel.id;
      prevChannelMessagesCountRef.current = messages.length;

      const jumpToBottom = () => {
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
      };

      jumpToBottom();
      const raf = requestAnimationFrame(jumpToBottom);
      const timer = setTimeout(jumpToBottom, 40);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(timer);
      };
    }
  }, [isFriendsView, selectedDmFriend, activeChannel?.id]);

  // Scroll when new messages arrive or are sent
  useEffect(() => {
    if (!activeChannel?.id) return;

    const currentCount = messages.length;

    // Older messages added at the top: the position is already kept, no automatic scroll
    if (prependAnchorRef.current) {
      prependAnchorRef.current = null;
      prevChannelMessagesCountRef.current = currentCount;
      return;
    }

    // Just arrived in the channel (initial load of the message list)
    if (isInitialChannelLoadRef.current) {
      if (messagesContainerRef.current) {
        messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
      }
      // The previous channel's list stays on screen until the new messages arrive: ignore it
      if (currentCount > 0 && messages[currentCount - 1]!.channelId === activeChannel.id) {
        isInitialChannelLoadRef.current = false;
      }
      prevChannelMessagesCountRef.current = currentCount;
      return;
    }

    // A new message was sent or received while the channel is active
    if (currentCount > prevChannelMessagesCountRef.current) {
      const isNearBottom = messagesContainerRef.current
        ? messagesContainerRef.current.scrollHeight -
            messagesContainerRef.current.scrollTop -
            messagesContainerRef.current.clientHeight <
          200
        : true;
      const lastMsg = messages[messages.length - 1];
      const isMyMessage = lastMsg?.authorId === userId;

      if (isNearBottom || isMyMessage) {
        scrollToBottomChannel(true);
      } else {
        setNewMessagesBelow(true);
      }
    } else {
      // Same count (reaction, deletion): adjust instantly if the user is already at the bottom
      if (messagesContainerRef.current) {
        const isNearBottom =
          messagesContainerRef.current.scrollHeight -
            messagesContainerRef.current.scrollTop -
            messagesContainerRef.current.clientHeight <
          150;
        if (isNearBottom) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
      }
    }

    prevChannelMessagesCountRef.current = currentCount;
  }, [messages, activeChannel?.id, userId]);

  // --- Private messages ---
  const prevDmFriendIdRef = useRef<string | null>(null);
  const prevDmMessagesCountRef = useRef<number>(0);
  const isInitialDmLoadRef = useRef<boolean>(true);

  // Jump to the bottom as soon as the DOM renders when switching conversation
  useLayoutEffect(() => {
    if (selectedDmFriend?.id && dmContainerRef.current) {
      dmContainerRef.current.scrollTop = dmContainerRef.current.scrollHeight;
    }
  }, [selectedDmFriend?.id]);

  // Reset the initial loading flag and make sure we are at the bottom without animation
  useEffect(() => {
    if (selectedDmFriend?.id) {
      isInitialDmLoadRef.current = true;
      prevDmFriendIdRef.current = selectedDmFriend.id;
      prevDmMessagesCountRef.current = (dmMessages[selectedDmFriend.id] || []).length;

      const jumpToBottom = () => {
        if (dmContainerRef.current) {
          dmContainerRef.current.scrollTop = dmContainerRef.current.scrollHeight;
        }
      };

      jumpToBottom();
      const raf = requestAnimationFrame(jumpToBottom);
      const timer = setTimeout(jumpToBottom, 40);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(timer);
      };
    }
  }, [selectedDmFriend?.id]);

  // Scroll when new messages arrive or are sent
  useEffect(() => {
    if (!selectedDmFriend?.id) return;

    const currentCount = (dmMessages[selectedDmFriend.id] || []).length;

    // Older messages added at the top: the position is already kept, no automatic scroll
    if (prependAnchorRef.current) {
      prependAnchorRef.current = null;
      prevDmMessagesCountRef.current = currentCount;
      return;
    }

    // Just opened the conversation (initial load of the message list)
    if (isInitialDmLoadRef.current) {
      if (dmContainerRef.current) {
        dmContainerRef.current.scrollTop = dmContainerRef.current.scrollHeight;
      }
      if (currentCount > 0) {
        isInitialDmLoadRef.current = false;
      }
      prevDmMessagesCountRef.current = currentCount;
      return;
    }

    // A new message was sent or received while the conversation is open
    if (currentCount > prevDmMessagesCountRef.current) {
      const isNearBottom = dmContainerRef.current
        ? dmContainerRef.current.scrollHeight -
            dmContainerRef.current.scrollTop -
            dmContainerRef.current.clientHeight <
          200
        : true;
      const lastMsg = (dmMessages[selectedDmFriend.id] || []).slice(-1)[0];
      const isMyMessage = lastMsg?.senderId === userId;

      if (isNearBottom || isMyMessage) {
        scrollToBottomDm(true);
      } else {
        setNewMessagesBelow(true);
      }
    } else {
      // Same count (reaction, deletion): adjust instantly if the user is already at the bottom
      if (dmContainerRef.current) {
        const isNearBottom =
          dmContainerRef.current.scrollHeight -
            dmContainerRef.current.scrollTop -
            dmContainerRef.current.clientHeight <
          150;
        if (isNearBottom) {
          dmContainerRef.current.scrollTop = dmContainerRef.current.scrollHeight;
        }
      }
    }

    prevDmMessagesCountRef.current = currentCount;
  }, [dmMessages, selectedDmFriend?.id, userId]);

  // Automatic scroll to the bottom when a reply starts (compensates for the Reply block height)
  useEffect(() => {
    if (replyTarget) {
      const timer1 = setTimeout(() => scrollToBottomChannel(true), 30);
      const timer2 = setTimeout(() => scrollToBottomChannel(true), 120);
      return () => {
        clearTimeout(timer1);
        clearTimeout(timer2);
      };
    }
  }, [replyTarget]);

  useEffect(() => {
    if (dmReplyTarget) {
      const timer1 = setTimeout(() => scrollToBottomDm(true), 30);
      const timer2 = setTimeout(() => scrollToBottomDm(true), 120);
      return () => {
        clearTimeout(timer1);
        clearTimeout(timer2);
      };
    }
  }, [dmReplyTarget]);

  return {
    scrollToBottomChannel,
    scrollToBottomDm,
    scrollToBottomActiveDiscussion,
    newMessagesBelow,
    jumpToNewMessages,
  };
}
