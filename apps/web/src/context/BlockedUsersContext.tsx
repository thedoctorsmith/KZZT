import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { BlockedUser } from '@kzzt/shared';
import { fetchWithAuth } from '../lib/api';
import { socket } from '../lib/socket';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import i18n from '../i18n';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

interface BlockedUsersContextValue {
  blockedUsers: BlockedUser[];
  blockedIds: Set<string>;
  blockUser: (target: { id: string; username: string }) => Promise<boolean>;
  unblockUser: (target: { id: string; username: string }) => Promise<boolean>;
  refreshBlockedUsers: () => Promise<void>;
}

const BlockedUsersContext = createContext<BlockedUsersContextValue | undefined>(undefined);

/**
 * Users blocked by the signed-in user: shared between the Friends screen, DMs
 * and channels (where their messages are hidden).
 */
export function BlockedUsersProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);

  const refreshBlockedUsers = useCallback(async () => {
    if (!user) {
      setBlockedUsers([]);
      return;
    }
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/blocked`);
      if (res.ok) {
        const data = await res.json();
        setBlockedUsers(Array.isArray(data) ? data : []);
      }
    } catch {}
  }, [user]);

  useEffect(() => {
    refreshBlockedUsers();
  }, [refreshBlockedUsers]);

  // Block or unblock done from another device or tab
  useEffect(() => {
    const onFriendUpdate = (data?: { type?: string }) => {
      if (data?.type === 'BLOCKS_CHANGED') refreshBlockedUsers();
    };
    socket.on('friend:update', onFriendUpdate);
    return () => {
      socket.off('friend:update', onFriendUpdate);
    };
  }, [refreshBlockedUsers]);

  const blockUser = useCallback(
    async (target: { id: string; username: string }) => {
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/block`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: target.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok)
          throw new Error(data.error || i18n.t('blockedUsersContext.couldNotBlockThisUser'));
        toast.success(
          i18n.t('blockedUsersContext.isBlockedNoMorePrivate', { username: target.username }),
          i18n.t('blockedUsersContext.networkUserBlocked'),
        );
        await refreshBlockedUsers();
        return true;
      } catch (err: any) {
        toast.error(
          err.message || i18n.t('blockedUsersContext.couldNotBlockThisUser'),
          i18n.t('app.networkError'),
        );
        return false;
      }
    },
    [refreshBlockedUsers, toast],
  );

  const unblockUser = useCallback(
    async (target: { id: string; username: string }) => {
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/block/${target.id}`, {
          method: 'DELETE',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok)
          throw new Error(data.error || i18n.t('blockedUsersContext.couldNotUnblockThisUser'));
        toast.success(
          i18n.t('blockedUsersContext.isUnblocked', { username: target.username }),
          i18n.t('blockedUsersContext.networkUserUnblocked'),
        );
        await refreshBlockedUsers();
        return true;
      } catch (err: any) {
        toast.error(
          err.message || i18n.t('blockedUsersContext.couldNotUnblockThisUser'),
          i18n.t('app.networkError'),
        );
        return false;
      }
    },
    [refreshBlockedUsers, toast],
  );

  const blockedIds = useMemo(() => new Set(blockedUsers.map((b) => b.id)), [blockedUsers]);

  const value = useMemo(
    () => ({ blockedUsers, blockedIds, blockUser, unblockUser, refreshBlockedUsers }),
    [blockedUsers, blockedIds, blockUser, unblockUser, refreshBlockedUsers],
  );

  return <BlockedUsersContext.Provider value={value}>{children}</BlockedUsersContext.Provider>;
}

export function useBlockedUsers(): BlockedUsersContextValue {
  const ctx = useContext(BlockedUsersContext);
  if (!ctx) throw new Error('useBlockedUsers doit être utilisé dans un BlockedUsersProvider');
  return ctx;
}
