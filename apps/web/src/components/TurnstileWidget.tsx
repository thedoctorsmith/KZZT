import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');
const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

// Site key read once from the API (null = CAPTCHA disabled on the server)
let siteKeyPromise: Promise<string | null> | null = null;
function fetchCaptchaSiteKey(): Promise<string | null> {
  if (!siteKeyPromise) {
    siteKeyPromise = fetch(`${API_BASE_URL}/api/auth/captcha-config`)
      .then((res) => (res.ok ? res.json() : { siteKey: null }))
      .then((data) => (typeof data?.siteKey === 'string' && data.siteKey ? data.siteKey : null))
      .catch(() => {
        siteKeyPromise = null; // retry on the next render
        return null;
      });
  }
  return siteKeyPromise;
}

let scriptPromise: Promise<TurnstileApi> | null = null;
function loadTurnstileScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_URL;
      script.async = true;
      script.onload = () =>
        window.turnstile
          ? resolve(window.turnstile)
          : reject(new Error(i18n.t('turnstileWidget.turnstileUnavailable')));
      script.onerror = () => {
        scriptPromise = null;
        script.remove();
        reject(new Error(i18n.t('turnstileWidget.turnstileUnavailable')));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

/** Whether the server requires a CAPTCHA (undefined until the configuration is known). */
export function useCaptchaSiteKey(): string | null | undefined {
  const [siteKey, setSiteKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    fetchCaptchaSiteKey().then((key) => {
      if (!cancelled) setSiteKey(key);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return siteKey;
}

interface TurnstileWidgetProps {
  siteKey: string;
  /** Token to attach to the request, or null if there is none (not validated yet, expired, error). */
  onToken: (token: string | null) => void;
  /** Increment to get a new token (a token works only once). */
  resetSignal?: number;
}

/**
 * Cloudflare Turnstile anti-bot check (sign-up, forgotten password).
 */
export function TurnstileWidget({ siteKey, onToken, resetSignal = 0 }: TurnstileWidgetProps) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'dark',
          size: 'flexible',
          language: 'fr',
          callback: (token: string) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        });
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
      }
      widgetIdRef.current = null;
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetSignal === 0) return;
    onTokenRef.current(null);
    if (widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetSignal]);

  if (loadError) {
    return (
      <p className="font-mono text-[11px] text-rose-400">
        {t('turnstileWidget.antiBotCheckUnavailableCheck')}
      </p>
    );
  }

  return <div ref={containerRef} className="min-h-[65px]" />;
}
