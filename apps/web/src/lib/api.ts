import { getAccessToken, isTokenNearingExpiry, setAccessToken } from './authToken';
import { sessionCache } from './sessionCache';
import i18n from '../i18n';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

/**
 * Public link to an app page (invitations): the site's domain, including from the desktop app,
 * whose internal address (tauri://…) opens nowhere else. In development: the local address.
 */
export const publicAppUrl = (path: string) =>
  `${import.meta.env.DEV ? window.location.origin : API_BASE_URL || window.location.origin}${path}`;

let refreshPromise: Promise<string | null> | null = null;

/**
 * Clears session data and user caches from local storage.
 * Kept: the device's audio settings, the keyboard sound and the welcome modal state
 * (shown only once). These are device preferences, with no personal data.
 */
export function purgeLocalSessionData() {
  sessionCache.clear();
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && (key.startsWith('kzzt_') || key.startsWith('dk_'))) {
      if (
        key === 'kzzt_audio_settings' ||
        key.startsWith('kzzt_welcome_shown_') ||
        key.startsWith('kzzt_keyboard_sound_')
      )
        continue;
      keysToRemove.push(key);
    }
  }
  for (const k of keysToRemove) {
    try {
      localStorage.removeItem(k);
    } catch {}
  }
}

/**
 * Gets a new access token through the HttpOnly refresh cookie.
 * Concurrent calls share the same request (the server rotates the cookie).
 *
 * - 401/403: session revoked or expired → local purge + `auth:session_expired` event.
 * - Network or server error (5xx, API restarting): the session is kept,
 *   the function just returns null and another attempt happens later.
 */
// Result of the last renewal: valid session, expired session (sign-in required),
// or server unreachable (network down, API restarting: retry without signing out).
let lastRefreshOutcome: 'ok' | 'expired' | 'unreachable' = 'unreachable';
export const getLastRefreshOutcome = () => lastRefreshOutcome;
// Profile returned by the last successful renewal (in memory only)
let lastRefreshedUser: any = null;
export const getLastRefreshedUser = () => lastRefreshedUser;

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });

      if (res.status === 401 || res.status === 403) {
        lastRefreshOutcome = 'expired';
        setAccessToken(null);
        purgeLocalSessionData();
        window.dispatchEvent(new CustomEvent('auth:session_expired'));
        return null;
      }
      if (!res.ok) {
        lastRefreshOutcome = 'unreachable';
        return null;
      }

      const data = await res.json();
      lastRefreshOutcome = 'ok';
      lastRefreshedUser = data.user;
      setAccessToken(data.accessToken);

      window.dispatchEvent(
        new CustomEvent('auth:token_refreshed', {
          detail: { accessToken: data.accessToken, user: data.user },
        }),
      );

      return data.accessToken as string;
    } catch (err) {
      console.warn('Erreur lors du refresh token:', err);
      lastRefreshOutcome = 'unreachable';
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Returns a usable access token: the one in memory if it stays valid
 * for at least another minute, otherwise a freshly renewed one.
 */
export async function ensureFreshAccessToken(): Promise<string | null> {
  const token = getAccessToken();
  if (token && !isTokenNearingExpiry(token, 60)) {
    return token;
  }
  return (await refreshAccessToken()) ?? token;
}

/**
 * Authenticated fetch that catches 401 errors and retries transparently
 */
export async function fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const token = await ensureFreshAccessToken();

  const headers = new Headers(options.headers || {});
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  // On 401 (token expired or invalid), try a transparent refresh, then replay the request
  if (response.status === 401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);

      response = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      });
    }
  }

  return response;
}

/**
 * Error message readable by the user. Browser network errors
 * ("Load failed", "Failed to fetch", "NetworkError…") are replaced with a French message.
 */
export function getErrorMessage(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : '';
  const isNetworkError =
    err instanceof TypeError &&
    /load failed|failed to fetch|networkerror|network request failed/i.test(message);
  if (isNetworkError) {
    return i18n.t('api.kzztServerUnreachableCheckYour');
  }
  return message || fallback;
}

/**
 * Resolves a media URL (avatar, server icon, attachment) so it works
 * both on the web and in the desktop app (Tauri).
 */
export function getMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  if (url.includes('/uploads/')) {
    const filename = url.split('/uploads/')[1];
    return `${API_BASE_URL}/uploads/${filename}`;
  }
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  return `${API_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export const getAvatarUrl = getMediaUrl;
