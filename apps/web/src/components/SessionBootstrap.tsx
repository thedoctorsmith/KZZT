import React, { useEffect, useState } from 'react';
import type { DmConversationSummary, FriendUser, Friendship } from '@kzzt/shared';
import { API_BASE_URL, fetchWithAuth } from '../lib/api';
import { sessionCache } from '../lib/sessionCache';
import {
  getScopedKey,
  STORAGE_CACHED_FRIENDS_KEY,
  STORAGE_CACHED_RECENT_DM_SENDERS_KEY,
  STORAGE_CACHED_SERVERS_KEY,
} from '../lib/navStorage';
import { StartupScreen } from './StartupScreen';

// Accounts whose data has already been loaded since the page opened
const bootstrappedUserIds = new Set<string>();

// Before showing the app, load into memory what the old browser caches used to provide
// at startup (servers and channels, friends, private message contacts). The app thus finds the
// last open conversation on its first render, without keeping anything personal in the browser.
export function SessionBootstrap({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  const [ready, setReady] = useState(() => bootstrappedUserIds.has(userId));

  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    const load = async (path: string, store: (data: any) => void) => {
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}${path}`);
        if (res.ok) store(await res.json());
      } catch {}
    };
    Promise.all([
      load('/api/servers', (data) =>
        sessionCache.setItem(
          getScopedKey(STORAGE_CACHED_SERVERS_KEY, userId),
          JSON.stringify(data.servers || []),
        ),
      ),
      load('/api/friends', (data: Friendship[]) =>
        sessionCache.setItem(
          getScopedKey(STORAGE_CACHED_FRIENDS_KEY, userId),
          JSON.stringify(data),
        ),
      ),
      load('/api/friends/conversations', (convos: DmConversationSummary[]) => {
        const senders: Record<string, FriendUser> = {};
        for (const c of convos) senders[c.friend.id] = c.friend;
        sessionCache.setItem(
          getScopedKey(STORAGE_CACHED_RECENT_DM_SENDERS_KEY, userId),
          JSON.stringify(senders),
        );
      }),
    ]).finally(() => {
      if (cancelled) return;
      // Even on failure: the app shows up and reloads its data itself
      bootstrappedUserIds.add(userId);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, ready]);

  return ready ? <>{children}</> : <StartupScreen />;
}
