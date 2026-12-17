import React, { useEffect, useState } from 'react';
import { socket } from '../lib/socket';
import { useToast } from '../context/ToastContext';
import type { UserStatusType } from '../components/UserStatusPopover';
import i18n from '../i18n';

const USER_STATUS_STORAGE_KEY = 'kzzt_user_status';

/**
 * Status chosen by the user (online, away, do not disturb, invisible), possibly
 * temporary: saved in localStorage, automatic expiry and sent to the server.
 */
export function useUserStatus(
  userId: string | undefined,
  setUserPresences: React.Dispatch<React.SetStateAction<Record<string, UserStatusType>>>,
) {
  const { toast } = useToast();

  const [myStatus, setMyStatus] = useState<UserStatusType>(() => {
    try {
      const raw = localStorage.getItem(USER_STATUS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.status) {
          if (parsed.expiresAt && Date.now() >= parsed.expiresAt) {
            localStorage.removeItem(USER_STATUS_STORAGE_KEY);
            return 'ONLINE';
          }
          return parsed.status;
        }
      }
    } catch {}
    return 'ONLINE';
  });
  const [statusExpiresAt, setStatusExpiresAt] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(USER_STATUS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.expiresAt) {
          if (Date.now() >= parsed.expiresAt) {
            return null;
          }
          return parsed.expiresAt;
        }
      }
    } catch {}
    return null;
  });

  // Keep checking whether the temporary status has expired
  useEffect(() => {
    if (!statusExpiresAt) return;

    const checkStatusExpiration = () => {
      if (Date.now() >= statusExpiresAt) {
        setMyStatus('ONLINE');
        setStatusExpiresAt(null);
        if (userId) {
          setUserPresences((prev) => ({ ...prev, [userId]: 'ONLINE' }));
        }
        localStorage.removeItem(USER_STATUS_STORAGE_KEY);
        socket.emit('user:status_change', { status: 'ONLINE' });
        toast.info(
          i18n.t('useUserStatus.yourTemporaryStatusExpiredYou'),
          i18n.t('useUserStatus.statusKzzt'),
        );
      }
    };

    checkStatusExpiration();
    const interval = setInterval(checkStatusExpiration, 4000);
    return () => clearInterval(interval);
  }, [statusExpiresAt, userId]);

  // Sync the status over the socket on connection
  useEffect(() => {
    if (userId) {
      socket.emit('user:status_change', { status: myStatus });
      setUserPresences((prev) => ({ ...prev, [userId]: myStatus }));
    }
  }, [userId, myStatus]);

  const handleUpdateMyStatus = (status: UserStatusType, durationMs: number | null) => {
    const expiresAt = durationMs ? Date.now() + durationMs : null;
    setMyStatus(status);
    setStatusExpiresAt(expiresAt);
    if (userId) {
      setUserPresences((prev) => ({ ...prev, [userId]: status }));
    }

    if (status === 'ONLINE' && !expiresAt) {
      localStorage.removeItem(USER_STATUS_STORAGE_KEY);
    } else {
      localStorage.setItem(USER_STATUS_STORAGE_KEY, JSON.stringify({ status, expiresAt }));
    }

    socket.emit('user:status_change', { status });
  };

  return { myStatus, statusExpiresAt, handleUpdateMyStatus };
}
