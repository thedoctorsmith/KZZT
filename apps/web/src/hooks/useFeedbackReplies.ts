import { useCallback, useEffect, useState } from 'react';
import { socket } from '../lib/socket';
import { API_BASE_URL, fetchWithAuth } from '../lib/api';

/** Unread team replies to the user's feedback (help button dot), updated live. */
export function useFeedbackReplies(userId: string | undefined) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!userId) return;
    fetchWithAuth(`${API_BASE_URL}/api/feedback/unread-replies`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (typeof data?.unread === 'number') setUnread(data.unread);
      })
      .catch(() => {});
    const onReplies = (data: { unread: number }) => setUnread(data.unread);
    socket.on('feedback:replies', onReplies);
    return () => {
      socket.off('feedback:replies', onReplies);
    };
  }, [userId]);

  const markRepliesSeen = useCallback(() => setUnread(0), []);
  return { unreadFeedbackReplies: unread, markRepliesSeen };
}
