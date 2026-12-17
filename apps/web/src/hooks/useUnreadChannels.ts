import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchWithAuth } from '../lib/api';
import { socket } from '../lib/socket';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

/**
 * Unread channels across all servers: state loaded at startup (and on every reconnection), then kept
 * up to date by the server's "new message" signal. The displayed channel is never unread.
 */
export function useUnreadChannels(
  isSignedIn: boolean,
  userId: string | undefined,
  viewedChannelId: string | undefined,
  blockedIds: Set<string>,
) {
  // Unread channel → its server and the number of unread mentions
  const [unread, setUnread] = useState<Map<string, { serverId: string; mentions: number }>>(
    new Map(),
  );
  const viewedRef = useRef(viewedChannelId);
  viewedRef.current = viewedChannelId;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const blockedRef = useRef(blockedIds);
  blockedRef.current = blockedIds;

  useEffect(() => {
    if (!isSignedIn) {
      setUnread(new Map());
      return;
    }
    const load = () =>
      fetchWithAuth(`${API_BASE_URL}/api/channels/unread`)
        .then((r) => (r.ok ? r.json() : null))
        .then((rows: { channelId: string; serverId: string; mentions: number }[] | null) => {
          if (!rows) return;
          setUnread(
            new Map(
              rows
                .filter((r) => r.channelId !== viewedRef.current)
                .map((r) => [r.channelId, { serverId: r.serverId, mentions: r.mentions }]),
            ),
          );
        })
        .catch(() => {});
    const onActivity = (data: {
      serverId: string;
      channelId: string;
      authorId: string;
      mentions: string[];
    }) => {
      if (data.authorId === userIdRef.current || blockedRef.current.has(data.authorId)) return;
      if (data.channelId === viewedRef.current) return;
      const mentioned = !!userIdRef.current && data.mentions.includes(userIdRef.current);
      setUnread((prev) => {
        const current = prev.get(data.channelId);
        if (current && !mentioned) return prev;
        return new Map(prev).set(data.channelId, {
          serverId: data.serverId,
          mentions: (current?.mentions ?? 0) + (mentioned ? 1 : 0),
        });
      });
    };
    void load();
    socket.on('connect', load);
    socket.on('channel:activity', onActivity);
    return () => {
      socket.off('connect', load);
      socket.off('channel:activity', onActivity);
    };
  }, [isSignedIn]);

  // Open channel: read
  useEffect(() => {
    if (!viewedChannelId) return;
    setUnread((prev) => {
      if (!prev.has(viewedChannelId)) return prev;
      const next = new Map(prev);
      next.delete(viewedChannelId);
      return next;
    });
  }, [viewedChannelId]);

  // Server → number of unread mentions (0: unread messages only)
  const unreadServers = useMemo(() => {
    const servers = new Map<string, number>();
    for (const { serverId, mentions } of unread.values())
      servers.set(serverId, (servers.get(serverId) ?? 0) + mentions);
    return servers;
  }, [unread]);
  return { unreadChannels: unread, unreadServers };
}
