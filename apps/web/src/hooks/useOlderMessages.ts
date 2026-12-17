import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fetchWithAuth } from '../lib/api';
import type { Channel, ChatMessage, DirectMessage, FriendUser } from '@kzzt/shared';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

/** Chat height and position right before older messages are added, to keep the reading position */
export type PrependAnchor = { el: HTMLDivElement; height: number; top: number };

interface OlderMessagesOptions {
  isFriendsView: boolean;
  activeChannel: Channel | null;
  activeChannelRef: React.MutableRefObject<Channel | null>;
  selectedDmFriend: FriendUser | null;
  selectedDmFriendRef: React.MutableRefObject<FriendUser | null>;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  channelHistory: { channelId: string | null; hasMore: boolean };
  setChannelHistory: React.Dispatch<
    React.SetStateAction<{ channelId: string | null; hasMore: boolean }>
  >;
  dmMessages: Record<string, DirectMessage[]>;
  setDmMessages: React.Dispatch<React.SetStateAction<Record<string, DirectMessage[]>>>;
  dmHasMore: Record<string, boolean>;
  setDmHasMore: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  /** Contacts whose older pages were loaded: a reload keeps them instead of replacing everything */
  dmOlderLoadedRef: React.MutableRefObject<Set<string>>;
  messagesContainerRef: React.RefObject<HTMLDivElement | null>;
  dmContainerRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Older history, loaded when scrolling up the chat (channels and private messages): 50 messages
 * at a time, added at the top without moving the reading position.
 */
export function useOlderMessages({
  isFriendsView,
  activeChannel,
  activeChannelRef,
  selectedDmFriend,
  selectedDmFriendRef,
  messages,
  setMessages,
  channelHistory,
  setChannelHistory,
  dmMessages,
  setDmMessages,
  dmHasMore,
  setDmHasMore,
  dmOlderLoadedRef,
  messagesContainerRef,
  dmContainerRef,
}: OlderMessagesOptions) {
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const isLoadingOlderRef = useRef(false);
  const prependAnchorRef = useRef<PrependAnchor | null>(null);

  // Does the displayed conversation still have older messages to load?
  const dmFriendId = selectedDmFriend?.id ?? null;
  const hasOlderMessages = dmFriendId
    ? !!dmHasMore[dmFriendId]
    : !isFriendsView &&
      !!activeChannel?.id &&
      channelHistory.channelId === activeChannel.id &&
      channelHistory.hasMore;

  // Load the previous 50 messages and add them at the top, without moving the reading position
  const loadOlderMessages = useCallback(async () => {
    if (isLoadingOlderRef.current || !hasOlderMessages) return;
    const container = dmFriendId ? dmContainerRef.current : messagesContainerRef.current;
    const list: Array<ChatMessage | DirectMessage> = dmFriendId
      ? dmMessages[dmFriendId] || []
      : messages;
    const oldest = list[0];
    if (!container || !oldest) return;
    if (!dmFriendId && (oldest as ChatMessage).channelId !== activeChannel?.id) return;

    const channelId = activeChannel?.id;
    const url = dmFriendId
      ? `${API_BASE_URL}/api/friends/${dmFriendId}/messages?limit=50&before=${oldest.id}`
      : `${API_BASE_URL}/api/channels/${channelId}/messages?limit=50&cursor=${oldest.id}`;
    // Did the user switch conversation during the load?
    const stillHere = () =>
      dmFriendId
        ? selectedDmFriendRef.current?.id === dmFriendId
        : !selectedDmFriendRef.current && activeChannelRef.current?.id === channelId;

    isLoadingOlderRef.current = true;
    setIsLoadingOlder(true);
    try {
      const res = await fetchWithAuth(url);
      if (!res.ok || !stillHere()) return;
      const data = await res.json();
      prependAnchorRef.current = {
        el: container,
        height: container.scrollHeight,
        top: container.scrollTop,
      };
      if (dmFriendId) {
        const older: DirectMessage[] = data.messages || [];
        dmOlderLoadedRef.current.add(dmFriendId);
        setDmMessages((prev) => {
          const current = prev[dmFriendId] || [];
          const known = new Set(current.map((m) => m.id));
          return { ...prev, [dmFriendId]: [...older.filter((m) => !known.has(m.id)), ...current] };
        });
        setDmHasMore((prev) => ({ ...prev, [dmFriendId]: !!data.hasMore }));
      } else {
        const older: ChatMessage[] = data.messages || [];
        setMessages((prev) => {
          const known = new Set(prev.map((m) => m.id));
          return [...older.filter((m) => !known.has(m.id)), ...prev];
        });
        setChannelHistory({ channelId: channelId ?? null, hasMore: !!data.nextCursor });
      }
    } catch (err) {
      console.warn("Erreur chargement de l'historique :", err);
    } finally {
      isLoadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  }, [hasOlderMessages, dmFriendId, dmMessages, messages, activeChannel?.id]);

  // Put the reading position back in place once the older messages are shown
  useLayoutEffect(() => {
    const anchor = prependAnchorRef.current;
    if (anchor) anchor.el.scrollTop = anchor.el.scrollHeight - anchor.height + anchor.top;
  }, [messages, dmMessages]);

  // Still near the top (short page, or a conversation that does not fill the screen): load more
  useEffect(() => {
    if (isLoadingOlder || !hasOlderMessages) return;
    const raf = requestAnimationFrame(() => {
      const container = dmFriendId ? dmContainerRef.current : messagesContainerRef.current;
      if (container && container.scrollTop < 200) loadOlderMessages();
    });
    return () => cancelAnimationFrame(raf);
  }, [isLoadingOlder, hasOlderMessages, dmFriendId, loadOlderMessages]);

  const handleChatScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (e.currentTarget.scrollTop < 200) loadOlderMessages();
  };

  return {
    prependAnchorRef,
    isLoadingOlder,
    hasOlderMessages,
    loadOlderMessages,
    handleChatScroll,
  };
}
