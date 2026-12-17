/**
 * Stores the access token (short-lived JWT) in memory only.
 *
 * It is never written to localStorage: an injected script (XSS) therefore cannot
 * grab it afterwards. The session persists through the HttpOnly refresh
 * cookie (dk_refresh_token), unreadable from JavaScript.
 */

/** Old localStorage key (from before in-memory storage), purged at startup. */
const LEGACY_STORAGE_KEY = 'dk_access_token';

let currentAccessToken: string | null = null;

export function getAccessToken(): string | null {
  return currentAccessToken;
}

export function setAccessToken(token: string | null): void {
  currentAccessToken = token;
}

export function purgeLegacyStoredToken(): void {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {}
}

function parseJwtPayload(token: string): { exp?: number; sub?: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64Url = parts[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join(''),
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

/** Token expiry date in milliseconds (null if unreadable). */
export function getTokenExpiryMs(token: string | null): number | null {
  if (!token) return null;
  const payload = parseJwtPayload(token);
  return payload?.exp ? payload.exp * 1000 : null;
}

/** True if the token is missing, unreadable or expires within `bufferSeconds`. */
export function isTokenNearingExpiry(token: string | null, bufferSeconds = 60): boolean {
  const expiry = getTokenExpiryMs(token);
  if (!expiry) return true;
  return Date.now() >= expiry - bufferSeconds * 1000;
}
