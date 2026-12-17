import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

export interface UsernameCheckResult {
  status: 'idle' | 'checking' | 'available' | 'error';
  message: string | null;
  isValid: boolean;
  isChecking: boolean;
}

export function useUsernameCheck(
  username: string,
  options?: {
    excludeUserId?: string;
    initialUsername?: string;
  },
): UsernameCheckResult {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'idle' | 'checking' | 'available' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [isValid, setIsValid] = useState<boolean>(false);
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const trimmed = (username || '').trim();

    // Empty
    if (!trimmed) {
      setStatus('idle');
      setMessage(null);
      setIsValid(false);
      setIsChecking(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    // Same as the user's initial username (profile unchanged)
    if (
      options?.initialUsername &&
      trimmed.toLowerCase() === options.initialUsername.toLowerCase()
    ) {
      setStatus('idle');
      setMessage(null);
      setIsValid(true);
      setIsChecking(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    // Immediate format check (allowed characters)
    if (!/^[a-zA-Z0-9_.]+$/.test(trimmed)) {
      setStatus('error');
      setMessage(t('username.badChars'));
      setIsValid(false);
      setIsChecking(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    // Minimum length check
    if (trimmed.length < 3) {
      setStatus('error');
      setMessage(t('username.tooShort'));
      setIsValid(false);
      setIsChecking(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    if (trimmed.length > 32) {
      setStatus('error');
      setMessage(t('username.tooLong'));
      setIsValid(false);
      setIsChecking(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    // Still typing: wait for the 1-second debounce
    setStatus('checking');
    setMessage(t('username.checking'));
    setIsChecking(true);
    setIsValid(false);

    if (timerRef.current) clearTimeout(timerRef.current);

    // 1-second debounce (1000ms)
    timerRef.current = setTimeout(async () => {
      try {
        const queryParams = new URLSearchParams({ username: trimmed });
        if (options?.excludeUserId) {
          queryParams.set('excludeUserId', options.excludeUserId);
        }

        const res = await fetch(
          `${API_BASE_URL}/api/auth/check-username?${queryParams.toString()}`,
        );
        if (!res.ok) {
          throw new Error(i18n.t('useUsernameCheck.serverError'));
        }

        const data = await res.json();
        if (data.available) {
          setStatus('available');
          setMessage(t('username.available'));
          setIsValid(true);
        } else {
          setStatus('error');
          const cleanMsg = data.message?.startsWith('✕')
            ? data.message
            : `✕ ${data.message || t('username.taken')}`;
          setMessage(cleanMsg);
          setIsValid(false);
        }
      } catch {
        setStatus('error');
        setMessage(t('username.checkFailed'));
        setIsValid(false);
      } finally {
        setIsChecking(false);
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [username, options?.excludeUserId, options?.initialUsername, t]);

  return { status, message, isValid, isChecking };
}
