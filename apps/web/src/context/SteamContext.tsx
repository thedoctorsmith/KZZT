import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { SteamMe, SteamNowPlaying } from '@kzzt/shared';
import { API_BASE_URL, fetchWithAuth, getErrorMessage } from '../lib/api';
import { socket } from '../lib/socket';
import { useAuth } from './AuthContext';
import i18n from '../i18n';

interface SteamContextValue {
  /** null until the state is loaded */
  me: SteamMe | null;
  setMe: (me: SteamMe) => void;
  refreshMe: () => Promise<void>;
  /** Contacts' current game (userId -> game) */
  nowPlaying: Record<string, SteamNowPlaying>;
}

const SteamContext = createContext<SteamContextValue | undefined>(undefined);

/** Sends a request to KZZT's Steam API and returns the JSON answer (readable error otherwise). */
export async function steamRequest<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    const res = await fetchWithAuth(`${API_BASE_URL}/api/steam${path}`, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || i18n.t('steamSettings.steamActionFailed'));
    return data as T;
  } catch (err) {
    throw new Error(getErrorMessage(err, i18n.t('steamSettings.steamActionFailed')), {
      cause: err,
    });
  }
}

/** The signed-in user's linked Steam account and their contacts' current games. */
export function SteamProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [me, setMe] = useState<SteamMe | null>(null);
  const [nowPlaying, setNowPlaying] = useState<Record<string, SteamNowPlaying>>({});

  const refreshMe = useCallback(async () => {
    if (!user) {
      setMe(null);
      return;
    }
    try {
      setMe(await steamRequest<SteamMe>('/me'));
    } catch {}
  }, [user]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    const onSync = ({ playing }: { playing: Record<string, SteamNowPlaying> }) =>
      setNowPlaying(playing ?? {});
    const onPlaying = ({ userId, game }: { userId: string; game: SteamNowPlaying | null }) =>
      setNowPlaying((prev) => {
        const next = { ...prev };
        if (game) next[userId] = game;
        else delete next[userId];
        return next;
      });
    socket.on('steam:playing_sync', onSync);
    socket.on('steam:playing', onPlaying);
    socket.on('steam:account_changed', refreshMe);
    return () => {
      socket.off('steam:playing_sync', onSync);
      socket.off('steam:playing', onPlaying);
      socket.off('steam:account_changed', refreshMe);
    };
  }, [refreshMe]);

  const value = useMemo(() => ({ me, setMe, refreshMe, nowPlaying }), [me, refreshMe, nowPlaying]);
  return <SteamContext.Provider value={value}>{children}</SteamContext.Provider>;
}

export function useSteam(): SteamContextValue {
  const ctx = useContext(SteamContext);
  if (!ctx) throw new Error('useSteam doit être utilisé dans un SteamProvider');
  return ctx;
}

/** "1 h 20", "12 min": time since the game started. */
export function formatPlayingSince(since: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** "120 h", "45 min": total play time. */
export function formatPlaytime(minutes: number): string {
  return minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
}
