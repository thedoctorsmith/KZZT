// Navigation preferences stored per account in the browser (ids only, no
// personal content): last open view and the voice channel to rejoin on restart. Also holds
// the names of the in-memory caches (lib/sessionCache) and the purge of old stored data.
import { getSessionUserId } from './sessionCache';

// App address: "/" is the marketing site (apps/web/site), the app lives under /app.
export const APP_PATH = '/app';

export const STORAGE_NAV_KEY = 'kzzt_active_nav';
export const STORAGE_CACHED_SERVERS_KEY = 'kzzt_cached_servers';
export const STORAGE_CACHED_FRIENDS_KEY = 'kzzt_cached_friends';
export const STORAGE_CACHED_DM_MESSAGES_KEY = 'kzzt_cached_dm_messages';
export const STORAGE_CACHED_DM_FRIEND_KEY = 'kzzt_cached_dm_friend';
export const STORAGE_CACHED_RECENT_DM_SENDERS_KEY = 'kzzt_cached_recent_dm_senders';
export const STORAGE_CACHED_PRESENCES_KEY = 'kzzt_cached_presences';

export function getScopedKey(baseKey: string, userId?: string | null): string {
  const id = userId || getSessionUserId();
  return id ? `${baseKey}_${id}` : baseKey;
}

// Purge of old account data left in the browser by previous versions:
// profile (with the email), friends, servers, private messages, presence, recent contacts, for every
// account. This data now only lives in memory (lib/sessionCache). What remains are preferences with no
// personal content: navigation and voice channel (ids), theme, emojis, widths, audio, status.
export function purgeLegacyUnscopedCaches() {
  const keysToRemove: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key === 'kzzt_cached_voice_session') continue; // voice channel ids only
      if (
        key.startsWith('kzzt_cached_') ||
        key.startsWith('dk_cached_') ||
        key === 'dk_user_session' ||
        key === 'kzzt_user' ||
        key === 'kzzt_active_nav' ||
        key === 'dk_active_nav'
      ) {
        keysToRemove.push(key);
      }
    }
  } catch {}
  for (const k of keysToRemove) {
    try {
      localStorage.removeItem(k);
    } catch {}
  }
}

// Runs as soon as the module loads
purgeLegacyUnscopedCaches();

export interface StoredNav {
  type: 'friends' | 'dm' | 'server';
  serverId?: string;
  channelId?: string;
  friendId?: string;
}

export function getStoredNav(userId?: string | null): StoredNav | null {
  try {
    const raw = localStorage.getItem(getScopedKey(STORAGE_NAV_KEY, userId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredNav(nav: StoredNav, userId?: string | null) {
  try {
    localStorage.setItem(getScopedKey(STORAGE_NAV_KEY, userId), JSON.stringify(nav));
  } catch {}
}

export const STORAGE_CACHED_VOICE_SESSION_KEY = 'kzzt_cached_voice_session';

export interface StoredVoiceSession {
  serverId: string;
  channelId: string;
}

export function getStoredVoiceSession(): StoredVoiceSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_CACHED_VOICE_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredVoiceSession(session: StoredVoiceSession | null) {
  try {
    if (!session) {
      localStorage.removeItem(STORAGE_CACHED_VOICE_SESSION_KEY);
    } else {
      localStorage.setItem(STORAGE_CACHED_VOICE_SESSION_KEY, JSON.stringify(session));
    }
  } catch {}
}
