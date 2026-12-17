import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { socket } from '../lib/socket';
import { soundEffects } from '../lib/soundEffects';

/**
 * Realtime room of the displayed channel: the previous one is left when switching channels. Sounds for channels
 * already opened (and for our voice channel's chat) then come through the content-free "channel:activity" signal.
 */
export function useChannelRoom(
  userId: string | undefined,
  activeVoiceChannelRef: RefObject<{ id: string } | null>,
) {
  const joinedRef = useRef<string | null>(null);
  const openedRef = useRef(new Set<string>());

  // Another account: the channels opened by the previous one no longer count
  useEffect(() => () => openedRef.current.clear(), [userId]);

  useEffect(() => {
    const onActivity = (data: { channelId: string; authorId: string }) => {
      if (data.authorId === userId) return;
      if (data.channelId === joinedRef.current) return; // "message:new" handles it
      if (
        !openedRef.current.has(data.channelId) &&
        data.channelId !== activeVoiceChannelRef.current?.id
      )
        return;
      soundEffects.playNewMessage();
    };
    socket.on('channel:activity', onActivity);
    return () => {
      socket.off('channel:activity', onActivity);
    };
  }, [userId, activeVoiceChannelRef]);

  /** isNewSocket: a real reconnection, the new socket is no longer in any room. */
  return useCallback((channelId: string, isNewSocket: boolean) => {
    const previous = isNewSocket ? null : joinedRef.current;
    if (previous && previous !== channelId) {
      // Before leaving: afterwards the server refuses "typing:stop" and "écrit…" would stay on screen
      socket.emit('typing:stop', { channelId: previous });
      socket.emit('channel:leave', { channelId: previous });
    }
    socket.emit('channel:join', { channelId });
    joinedRef.current = channelId;
    openedRef.current.add(channelId);
  }, []);
}
