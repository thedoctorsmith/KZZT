import { useEffect, useState } from 'react';
import type { PinnedMessage } from '@kzzt/shared';
import { API_BASE_URL, fetchWithAuth } from '../lib/api';
import { socket } from '../lib/socket';

/** Pinned messages of the displayed channel, kept up to date live (pin, edit, delete). */
export function useChannelPins(channelId: string | undefined) {
  const [pins, setPins] = useState<PinnedMessage[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPins([]);
    if (!channelId) return;
    let alive = true;
    const load = () => {
      setLoading(true);
      fetchWithAuth(`${API_BASE_URL}/api/channels/${channelId}/pins`)
        .then((r) => (r.ok ? r.json() : null))
        .then((list: PinnedMessage[] | null) => {
          if (alive && list) setPins(list);
        })
        .catch(() => {})
        .finally(() => alive && setLoading(false));
    };
    const onPinned = (d: { channelId: string }) => d.channelId === channelId && load();
    const onDeleted = (d: { channelId: string; messageId: string }) =>
      d.channelId === channelId && setPins((prev) => prev.filter((m) => m.id !== d.messageId));
    const onEdited = (d: {
      channelId: string;
      messageId: string;
      content: string;
      mentions: string[];
      updatedAt: string;
    }) =>
      d.channelId === channelId &&
      setPins((prev) =>
        prev.map((m) =>
          m.id === d.messageId
            ? { ...m, content: d.content, mentions: d.mentions, updatedAt: d.updatedAt }
            : m,
        ),
      );

    load();
    socket.on('connect', load);
    socket.on('message:pinned', onPinned);
    socket.on('message:deleted', onDeleted);
    socket.on('message:edited', onEdited);
    return () => {
      alive = false;
      socket.off('connect', load);
      socket.off('message:pinned', onPinned);
      socket.off('message:deleted', onDeleted);
      socket.off('message:edited', onEdited);
    };
  }, [channelId]);

  return { pins, loading };
}
