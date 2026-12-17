import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2, Monitor, ScanLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import {
  QR_SCANNER_EVENT,
  decideQrLogin,
  parseQrLoginText,
  scanQrLogin,
  takePendingQrCode,
  type QrLoginRequestInfo,
} from '../lib/qrLogin';

const BACKDROP =
  'fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-modal-backdrop';
const PANEL =
  'relative w-full max-w-md bg-[#111622] border border-[#00f59b]/50 shadow-[0_0_40px_rgba(var(--theme-color-rgb,0,245,155),0.2)] p-6 clip-chamfer animate-modal-content';
const CLOSE_BTN =
  'font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white transition cursor-pointer';

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

function Header({ title }: { title: string }) {
  return (
    <div className="mb-4">
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />
      <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase">
        {title}
      </h2>
    </div>
  );
}

/** QR reader using the camera (phone). Returns the sign-in code it read. */
function QrScannerModal({
  onCode,
  onClose,
}: {
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [notKzzt, setNotKzzt] = useState(false);
  useEscape(onClose);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
      } catch {
        setError(i18n.t('qr.cameraDenied'));
        return;
      }
      if (stopped) return stream.getTracks().forEach((track) => track.stop());
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play().catch(() => {});

      // Native reader when available (Chrome Android), otherwise jsQR (Safari)
      const Detector = (window as any).BarcodeDetector;
      const native = Detector ? new Detector({ formats: ['qr_code'] }) : null;
      const jsQR = native ? null : (await import('jsqr')).default;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      let busy = false;

      const scan = async () => {
        if (stopped) return;
        if (!busy && video.readyState >= 2 && video.videoWidth) {
          busy = true;
          let text: string | null = null;
          try {
            if (native) {
              text = (await native.detect(video))[0]?.rawValue ?? null;
            } else {
              const scale = Math.min(1, 640 / video.videoWidth);
              canvas.width = Math.round(video.videoWidth * scale);
              canvas.height = Math.round(video.videoHeight * scale);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              text =
                jsQR!(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ??
                null;
            }
          } catch {}
          busy = false;
          if (text) {
            const code = parseQrLoginText(text);
            if (code) {
              stopped = true;
              onCode(code);
              return;
            }
            setNotKzzt(true);
          }
        }
        raf = requestAnimationFrame(scan);
      };
      scan();
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <div className={BACKDROP} onClick={onClose}>
      <div
        className={PANEL}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t('qr.scanTitle')}
      >
        <Header title={t('qr.scanTitle')} />
        <p className="font-mono text-xs text-[#717588] mb-3">{t('qr.scanHint')}</p>
        <div className="relative aspect-square bg-black border border-[#2c3144] overflow-hidden">
          <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
          {!error && (
            <div className="absolute inset-[18%] border-2 border-[#00f59b] shadow-[0_0_0_2000px_rgba(0,0,0,0.35)] pointer-events-none">
              <ScanLine className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 text-[#00f59b]/70" />
            </div>
          )}
          {error && (
            <div className="absolute inset-0 flex items-center justify-center p-5 font-mono text-xs text-rose-300 text-center">
              {error}
            </div>
          )}
        </div>
        {notKzzt && !error && (
          <p className="mt-2 font-mono text-[11px] text-[#ffc857]">{t('qr.notKzzt')}</p>
        )}
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} className={CLOSE_BTN}>
            [ {t('common.close').toUpperCase()} ]
          </button>
        </div>
      </div>
    </div>
  );
}

/** The phone confirms (or refuses) the computer's sign-in. */
function QrApproveModal({ code, onClose }: { code: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [info, setInfo] = useState<QrLoginRequestInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<'approved' | 'refused' | null>(null);
  useEscape(onClose);

  useEffect(() => {
    scanQrLogin(code)
      .then(setInfo)
      .catch((err) => setError(err instanceof Error ? err.message : i18n.t('qr.invalid')));
  }, [code]);

  const decide = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await decideQrLogin(code, approve);
      setDone(approve ? 'approved' : 'refused');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('qr.actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const ago = info
    ? Math.max(0, Math.round((Date.now() - new Date(info.createdAt).getTime()) / 1000))
    : 0;

  return (
    <div className={BACKDROP}>
      <div className={PANEL} role="dialog" aria-label={t('qr.approveLabel')}>
        <Header title={t('qr.approveTitle')} />

        {done ? (
          <div className="flex items-start gap-3 p-3 border border-[#00f59b]/40 bg-[#00f59b]/10 font-mono text-xs text-[#00f59b]">
            <Check className="w-4 h-4 shrink-0" />
            <span>{done === 'approved' ? t('qr.approved') : t('qr.refusedDone')}</span>
          </div>
        ) : !info && !error ? (
          <div className="flex items-center gap-2 font-mono text-xs text-[#717588]">
            <Loader2 className="w-4 h-4 animate-spin text-[#00f59b]" />
            <span>{t('qr.reading')}</span>
          </div>
        ) : (
          <>
            {info && (
              <>
                <p className="font-mono text-xs text-[#9ea1b2] mb-2">{t('qr.deviceAsks')}</p>
                <div className="flex items-center gap-3 p-3 bg-[#1a1d29] border border-[#2c3144] mb-3">
                  <Monitor className="w-5 h-5 text-[#00f59b] shrink-0" />
                  <div className="min-w-0 font-mono">
                    <div className="text-sm font-bold text-white truncate">{info.device}</div>
                    <div className="text-[11px] text-[#717588]">
                      IP {info.ip} ·{' '}
                      {ago < 60
                        ? t('qr.secondsAgo', { count: ago })
                        : t('qr.minutesAgo', { count: Math.round(ago / 60) })}
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 p-3 border border-[#ffc857]/40 bg-[#ffc857]/10 font-mono text-[11px] leading-relaxed text-[#ffc857] mb-4">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t('qr.warning')}</span>
                </div>
              </>
            )}
            {error && <p className="mb-4 font-mono text-xs text-rose-300">{error}</p>}
            {info && (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => decide(false)}
                  className="flex-1 clip-chamfer-sm px-4 py-2.5 border border-rose-500/50 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-['Space_Grotesk'] font-bold text-xs uppercase transition cursor-pointer disabled:opacity-40"
                >
                  {t('qr.refuse')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => decide(true)}
                  className="flex-1 clip-chamfer-sm px-4 py-2.5 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase transition neon-glow cursor-pointer disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  &gt; {t('qr.approve')}
                </button>
              </div>
            )}
          </>
        )}

        {(done || error || !info) && (
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={onClose} className={CLOSE_BTN}>
              [ {t('common.close').toUpperCase()} ]
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * For a signed-in person: approval of a code read by the camera (/app/qr#… link)
 * or by the built-in reader ("Scanner" button in the settings).
 */
export function QrLoginHost() {
  const [code, setCode] = useState<string | null>(() => takePendingQrCode());
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    const open = () => setScanning(true);
    window.addEventListener(QR_SCANNER_EVENT, open);
    return () => window.removeEventListener(QR_SCANNER_EVENT, open);
  }, []);

  const onCode = useCallback((c: string) => {
    setScanning(false);
    setCode(c);
  }, []);
  const closeScanner = useCallback(() => setScanning(false), []);
  const closeApprove = useCallback(() => setCode(null), []);

  return (
    <>
      {scanning && <QrScannerModal onCode={onCode} onClose={closeScanner} />}
      {code && <QrApproveModal code={code} onClose={closeApprove} />}
    </>
  );
}
