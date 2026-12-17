import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, RefreshCw, Smartphone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { useAuth } from '../context/AuthContext';
import { pollQrLogin, startQrLogin, type QrLoginTicket } from '../lib/qrLogin';

const POLL_MS = 2000;
type PanelState = 'loading' | 'ready' | 'scanned' | 'refused' | 'error';

/**
 * The computer's sign-in screen: "OU AVEC UN CODE QR". The code renews itself when it
 * expires; once approved on a signed-in phone, the session opens here.
 */
export function QrLoginPanel() {
  const { t } = useTranslation();
  const { setSession } = useAuth();
  const [ticket, setTicket] = useState<QrLoginTicket | null>(null);
  const [state, setState] = useState<PanelState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const doneRef = useRef(false);

  // New code (on mount, on expiry, or on demand)
  useEffect(() => {
    let cancelled = false;
    setState('loading');
    startQrLogin()
      .then((next) => {
        if (cancelled) return;
        setTicket(next);
        setState('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : i18n.t('qr.unavailable'));
        setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [round]);

  // Waiting for approval
  useEffect(() => {
    if (!ticket || state === 'loading' || state === 'refused' || state === 'error') return;
    let stopped = false;
    const tick = async () => {
      if (stopped || doneRef.current || document.hidden) return;
      try {
        const res = await pollQrLogin(ticket.pollToken);
        if (stopped) return;
        if (res.status === 'approved') {
          doneRef.current = true;
          setSession(res.user, res.accessToken);
        } else if (res.status === 'scanned') {
          setState('scanned');
        } else if (res.status === 'refused') {
          setState('refused');
        } else if (res.status === 'expired') {
          setRound((r) => r + 1);
        }
      } catch {
        // Momentary network issue: retry on the next pass
      }
    };
    const timer = setInterval(tick, POLL_MS);
    // Code never scanned: request a new one when it expires. Once scanned, the server extends it
    // while the phone answers, and the server is the one that says when it has expired.
    const expiry =
      state === 'ready'
        ? setTimeout(
            () => setRound((r) => r + 1),
            Math.max(5000, new Date(ticket.expiresAt).getTime() - Date.now()),
          )
        : undefined;
    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(expiry);
    };
  }, [ticket, state, setSession]);

  return (
    <div className="flex flex-col items-center text-center">
      <span className="self-start font-mono text-[11px] font-semibold uppercase tracking-wider text-[#00f59b] mb-1.5">
        {t('qr.orWithQr')}
      </span>

      <div className="relative w-[188px] h-[188px] border border-[#2c3144] bg-[#e8ecf5] flex items-center justify-center">
        {ticket && (
          <img
            src={ticket.qrImage}
            alt={t('qr.alt')}
            draggable={false}
            className={`w-full h-full ${state === 'ready' ? '' : 'opacity-10'}`}
          />
        )}
        {state === 'loading' && (
          <Loader2 className="absolute w-6 h-6 animate-spin text-[#0b0d14]" />
        )}
        {state === 'scanned' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#141622]/95 p-3">
            <Smartphone className="w-7 h-7 text-[#00f59b]" />
            <span className="font-mono text-[11px] text-white leading-snug">{t('qr.scanned')}</span>
            <Loader2 className="w-4 h-4 animate-spin text-[#00f59b]" />
            {/* Tab closed on the phone, wrong account…: the user can take back control */}
            <button
              type="button"
              onClick={() => setRound((r) => r + 1)}
              className="mt-1 font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white transition cursor-pointer"
            >
              [ {t('qr.newCode')} ]
            </button>
          </div>
        )}
        {(state === 'refused' || state === 'error') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#141622]/95 p-3">
            <span className="font-mono text-[11px] text-rose-300 leading-snug">
              {state === 'refused' ? t('qr.refused') : error}
            </span>
            <button
              type="button"
              onClick={() => setRound((r) => r + 1)}
              className="px-3 py-1.5 bg-[#1a1d29] hover:bg-[#00f59b] hover:text-black border border-[#2c3144] hover:border-[#00f59b] text-[#00f59b] font-mono text-xs font-bold uppercase transition cursor-pointer clip-chamfer-xs flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t('qr.newCode')}</span>
            </button>
          </div>
        )}
        {doneRef.current && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#141622]/95">
            <Check className="w-8 h-8 text-[#00f59b]" />
          </div>
        )}
      </div>
    </div>
  );
}
