import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { AuthUser, LoginInput, RegisterInput } from '@kzzt/shared';
import {
  fetchWithAuth,
  getLastRefreshOutcome,
  purgeLocalSessionData,
  refreshAccessToken,
} from '../lib/api';
import { setSessionUserId } from '../lib/sessionCache';
import { socket } from '../lib/socket';
import { isDesktopApp } from '../lib/pushToTalk';
import {
  getAccessToken as getInMemoryAccessToken,
  isTokenNearingExpiry,
  purgeLegacyStoredToken,
  setAccessToken as setInMemoryAccessToken,
} from '../lib/authToken';
import i18n from '../i18n';

// Sign-in requests: the desktop app names itself, for the list of signed-in devices
const AUTH_HEADERS: Record<string, string> = isDesktopApp()
  ? { 'Content-Type': 'application/json', 'X-KZZT-Client': 'desktop' }
  : { 'Content-Type': 'application/json' };

interface AuthContextType {
  user: AuthUser | null;
  /**
   * Token obtained when the session opened (null when signed out). It is not updated on
   * each renewal: for a request, use fetchWithAuth or getAccessToken() (lib/authToken).
   */
  accessToken: string | null;
  isLoading: boolean;
  /** Startup on hold: the server is not answering yet (automatic retry) */
  isServerUnreachable: boolean;
  /** Returns a challenge if two-factor authentication is on (the code is then requested) */
  login: (credentials: LoginInput) => Promise<{
    twoFactorRequired: true;
    method: 'totp' | 'email';
    challengeToken: string;
  } | void>;
  completeTwoFactorLogin: (
    challengeToken: string,
    code: string,
  ) => Promise<{ usedBackupCode: boolean }>;
  register: (
    data: RegisterInput,
  ) => Promise<{ message: string; email: string; pollToken?: string }>;
  verifyEmail: (
    token: string,
    autoSetSession?: boolean,
  ) => Promise<{ user: AuthUser; accessToken: string }>;
  pollVerification: (
    email: string,
    pollToken: string,
  ) => Promise<{ verified: boolean; user?: AuthUser; accessToken?: string }>;
  setSession: (user: AuthUser, accessToken: string) => void;
  resendVerification: (
    email: string,
  ) => Promise<{ success: boolean; message: string; pollToken?: string }>;
  forgotPassword: (
    email: string,
    captchaToken?: string | null,
  ) => Promise<{ success: boolean; message: string }>;
  resetPassword: (
    token: string,
    newPassword: string,
  ) => Promise<{ success: boolean; message: string }>;
  validateInvite: (code: string) => Promise<any>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<string | null>;
  updateUser: (updated: AuthUser) => void;
  setStealthKey: (
    currentPassword: string,
    stealthKey?: string | null,
  ) => Promise<{ success: boolean; message: string; user?: AuthUser }>;
  revealStealthKey: (currentPassword: string) => Promise<string | null>;
  verifyStealthKeyLocal: (enteredKey: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');
// Sync between tabs (sign-out, account switch) without writing anything about the account
// in the browser: the profile (email included) only lives in memory.
const SESSION_CHANNEL_NAME = 'kzzt-session';

type SessionSignal = ({ type: 'logout' } | { type: 'login'; userId: string }) & { tabId: string };
// Id of this tab: a tab ignores its own signals (otherwise it would start a duplicate
// renewal, which the server would treat as token theft).
const TAB_ID =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : String(Math.random());
function broadcastSession(signal: { type: 'logout' } | { type: 'login'; userId: string }) {
  try {
    const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
    channel.postMessage({ ...signal, tabId: TAB_ID });
    channel.close();
  } catch {}
}
// Delay between two attempts when the server does not answer at startup
const STARTUP_RETRY_MS = 4000;
// Access token renewal (15 min on the server): checked regularly,
// renewed as soon as less than 2 minutes are left.
const TOKEN_CHECK_INTERVAL_MS = 30 * 1000;
const TOKEN_REFRESH_BUFFER_SECONDS = 120;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Profile kept in memory only: it is fetched again from the server every time the app opens
  const [user, setUser] = useState<AuthUser | null>(null);
  // Server unreachable at startup: waiting screen and retry, instead of the sign-in screen
  const [isServerUnreachable, setIsServerUnreachable] = useState(false);
  // Account id known to modules outside React (preferences stored per account)
  setSessionUserId(user?.id ?? null);

  // Access token kept in memory only (never in localStorage)
  const [accessToken, setAccessTokenState] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);

  const userRef = useRef(user);
  userRef.current = user;

  const applyAccessToken = (token: string | null) => {
    setInMemoryAccessToken(token);
    setAccessTokenState(token);
  };

  const clearClientSession = () => {
    setUser(null);
    applyAccessToken(null);
    // Clear every session data and user cache from local storage
    purgeLocalSessionData();
    // Realtime connection restarted from scratch, without an account: the server forgets the old user
    // (presence offline, none of their private events in this window any more)
    if (socket.connected) {
      socket.disconnect();
      socket.connect();
    }
  };

  // Refresh through the HttpOnly cookie (concurrent requests are merged in lib/api).
  // Success → auth:token_refreshed event; session revoked → auth:session_expired;
  // network/server error → null, the local session is kept.
  const refreshSession = (): Promise<string | null> => refreshAccessToken();

  useEffect(() => {
    // Renewal succeeded. The fresh token is already in memory (lib/authToken): the React state
    // is only replaced at the start of a session or on an account switch, so the effects that
    // depend on `accessToken` (reloads, sockets) do not rerun every 13 minutes.
    function handleTokenRefreshed(e: Event) {
      const custom = e as CustomEvent<{ accessToken: string; user: AuthUser }>;
      if (!custom.detail) return;
      const { accessToken: freshToken, user: freshUser } = custom.detail;
      const isSameAccount = userRef.current?.id === freshUser.id;
      setUser((prev) =>
        prev && JSON.stringify(prev) === JSON.stringify(freshUser) ? prev : freshUser,
      );
      setAccessTokenState((prev) => (prev && isSameAccount ? prev : freshToken));
    }

    function handleSessionExpired() {
      clearClientSession();
    }

    window.addEventListener('auth:token_refreshed', handleTokenRefreshed);
    window.addEventListener('auth:session_expired', handleSessionExpired);

    // Restore the session at startup through the HttpOnly cookie. Server unreachable (network
    // down, API restarting): stay on the startup screen and retry regularly.
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    async function checkSession() {
      purgeLegacyStoredToken();
      await refreshAccessToken();
      if (disposed) return;
      if (getLastRefreshOutcome() === 'unreachable') {
        setIsServerUnreachable(true);
        retryTimer = setTimeout(checkSession, STARTUP_RETRY_MS);
        return;
      }
      setIsServerUnreachable(false);
      setIsLoading(false);
    }
    checkSession();

    // Cross-tab sync: sign-out or account switch in another tab
    let sessionChannel: BroadcastChannel | null = null;
    try {
      sessionChannel = new BroadcastChannel(SESSION_CHANNEL_NAME);
      sessionChannel.onmessage = (e: MessageEvent<SessionSignal>) => {
        const signal = e.data;
        if (!signal || signal.tabId === TAB_ID) return;
        if (signal.type === 'logout') {
          if (userRef.current) clearClientSession();
        } else if (signal.type === 'login' && signal.userId !== userRef.current?.id) {
          // The cookie now belongs to this account: get the matching token
          refreshAccessToken();
        }
      };
    } catch {}

    // Renew before expiry (and retry after a network drop)
    const renewIfNeeded = () => {
      if (!userRef.current) return;
      if (isTokenNearingExpiry(getInMemoryAccessToken(), TOKEN_REFRESH_BUFFER_SECONDS)) {
        refreshAccessToken();
      }
    };
    const interval = setInterval(renewIfNeeded, TOKEN_CHECK_INTERVAL_MS);

    // When coming back to the tab or the network (e.g. after the computer wakes up)
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') renewIfNeeded();
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', renewIfNeeded);

    return () => {
      window.removeEventListener('auth:token_refreshed', handleTokenRefreshed);
      window.removeEventListener('auth:session_expired', handleSessionExpired);
      sessionChannel?.close();
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', renewIfNeeded);
      clearInterval(interval);
    };
  }, []);

  const login = async (credentials: LoginInput) => {
    const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: AUTH_HEADERS,
      credentials: 'include',
      body: JSON.stringify(credentials),
    });

    const data = await response.json();
    if (!response.ok) {
      // code 'CAPTCHA_REQUIRED': too many failures on this account, the screen shows the anti-bot check
      throw Object.assign(new Error(data.error || i18n.t('authContext.signInFailed')), {
        code: data.code,
      });
    }

    // Correct password but two-factor authentication on: the code is requested before the session
    if (data.twoFactorRequired && typeof data.challengeToken === 'string') {
      return {
        twoFactorRequired: true as const,
        // Code from the authenticator app, or sent by e-mail for a device never used before
        method: data.method === 'email' ? ('email' as const) : ('totp' as const),
        challengeToken: data.challengeToken,
      };
    }

    establishSession(data);
  };

  const completeTwoFactorLogin = async (challengeToken: string, code: string) => {
    const response = await fetch(`${API_BASE_URL}/api/auth/2fa/login`, {
      method: 'POST',
      headers: AUTH_HEADERS,
      credentials: 'include',
      body: JSON.stringify({ challengeToken, code }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || i18n.t('auth.errors.wrongCode'));
    }
    establishSession(data);
    return { usedBackupCode: Boolean(data.usedBackupCode) };
  };

  /** Opens the local session after a successful sign-in (password, then the 2FA code if needed). */
  const establishSession = (data: { user: AuthUser; accessToken: string }) => {
    // Clear leftover caches from old sessions before setting up the new one
    clearClientSession();
    setUser(data.user);
    applyAccessToken(data.accessToken);
    broadcastSession({ type: 'login', userId: data.user.id });
  };

  const register = async (
    data: RegisterInput,
  ): Promise<{ message: string; email: string; pollToken?: string }> => {
    const response = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });

    const resData = await response.json();
    if (!response.ok) {
      throw new Error(resData.error || i18n.t('authContext.signUpFailed'));
    }

    return resData;
  };

  const setSession = (newUser: AuthUser, newToken: string) => {
    // If the previous session belonged to another user, clear the cache first
    if (userRef.current && userRef.current.id !== newUser.id) {
      clearClientSession();
    }

    setUser(newUser);
    applyAccessToken(newToken);
    broadcastSession({ type: 'login', userId: newUser.id });
  };

  const verifyEmail = async (
    token: string,
    autoSetSession: boolean = false,
  ): Promise<{ user: AuthUser; accessToken: string }> => {
    const response = await fetch(`${API_BASE_URL}/api/auth/verify-email`, {
      method: 'POST',
      headers: AUTH_HEADERS,
      credentials: 'include',
      body: JSON.stringify({ token }),
    });

    const resData = await response.json();
    if (!response.ok) {
      throw new Error(resData.error || i18n.t('authContext.couldNotVerifyThisE'));
    }

    try {
      sessionStorage.setItem('kzzt_show_welcome_modal', 'true');
    } catch {}

    if (autoSetSession) {
      // Clear any leftover cache from a previous session
      clearClientSession();
      setUser(resData.user);
      applyAccessToken(resData.accessToken);
      broadcastSession({ type: 'login', userId: resData.user.id });
    }

    return resData;
  };

  const pollVerification = async (
    email: string,
    pollToken: string,
  ): Promise<{ verified: boolean; user?: AuthUser; accessToken?: string }> => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/poll-verification`, {
        method: 'POST',
        headers: AUTH_HEADERS,
        credentials: 'include',
        body: JSON.stringify({ email, pollToken }),
      });

      if (!response.ok) return { verified: false };
      const data = await response.json();
      if (data.verified && data.user && data.accessToken) {
        try {
          sessionStorage.setItem('kzzt_show_welcome_modal', 'true');
        } catch {}

        return { verified: true, user: data.user, accessToken: data.accessToken };
      }
      return { verified: false };
    } catch {
      return { verified: false };
    }
  };

  const resendVerification = async (
    email: string,
  ): Promise<{ success: boolean; message: string; pollToken?: string }> => {
    const response = await fetch(`${API_BASE_URL}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });

    const resData = await response.json();
    if (!response.ok) {
      throw new Error(resData.error || i18n.t('authContext.couldNotResendTheE'));
    }

    return resData;
  };

  const forgotPassword = async (
    email: string,
    captchaToken?: string | null,
  ): Promise<{ success: boolean; message: string }> => {
    const response = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, ...(captchaToken ? { captchaToken } : {}) }),
    });

    const resData = await response.json();
    if (!response.ok) {
      throw new Error(resData.error || i18n.t('authContext.couldNotProcessTheRequest'));
    }

    return resData;
  };

  const resetPassword = async (
    token: string,
    newPassword: string,
  ): Promise<{ success: boolean; message: string }> => {
    const response = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });

    const resData = await response.json();
    if (!response.ok) {
      throw new Error(resData.error || i18n.t('authContext.couldNotResetThePassword'));
    }

    return resData;
  };

  const validateInvite = async (code: string): Promise<any> => {
    const response = await fetch(`${API_BASE_URL}/api/auth/invite/${encodeURIComponent(code)}`);
    const resData = await response.json();
    if (!response.ok) {
      throw new Error(resData.error || i18n.t('authContext.invalidOrExpiredInvitation'));
    }
    return resData;
  };

  const logout = async () => {
    try {
      await fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      clearClientSession();
      broadcastSession({ type: 'logout' });
      window.dispatchEvent(new CustomEvent('auth:session_expired'));
    }
  };

  const updateUser = (updated: AuthUser) => {
    setUser(updated);
  };

  const setStealthKey = async (currentPassword: string, stealthKey?: string | null) => {
    const response = await fetchWithAuth(`${API_BASE_URL}/api/auth/stealth-key`, {
      method: 'POST',
      body: JSON.stringify({ currentPassword, stealthKey }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || i18n.t('authContext.couldNotSetUpThe'));
    }

    if (data.user) {
      updateUser(data.user);
    }
    return data;
  };

  const revealStealthKey = async (currentPassword: string): Promise<string | null> => {
    const response = await fetchWithAuth(`${API_BASE_URL}/api/auth/stealth-key/reveal`, {
      method: 'POST',
      body: JSON.stringify({ currentPassword }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || i18n.t('authContext.couldNotRevealTheDecryption'));
    }
    return data.stealthKey ?? null;
  };

  const verifyStealthKeyLocal = async (enteredKey: string): Promise<boolean> => {
    if (!user?.stealthKeyHash) return false;
    const trimmed = enteredKey.trim();
    if (!trimmed) return false;

    try {
      const msgBuffer = new TextEncoder().encode(trimmed);
      const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hashHex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
      return hashHex === user.stealthKeyHash;
    } catch {
      return false;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        isLoading,
        isServerUnreachable,
        login,
        completeTwoFactorLogin,
        register,
        verifyEmail,
        pollVerification,
        setSession,
        resendVerification,
        forgotPassword,
        resetPassword,
        validateInvite,
        logout,
        refreshSession,
        updateUser,
        setStealthKey,
        revealStealthKey,
        verifyStealthKeyLocal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth doit être utilisé au sein d’un AuthProvider');
  }
  return context;
}
