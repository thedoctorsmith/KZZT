import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, X } from 'lucide-react';
import { onLinkConfirmation, type LinkConfirmation } from '../lib/linkGuard';
import { CyberCheckbox } from './CyberCheckbox';
import { Trans, useTranslation } from 'react-i18next';

/** Confirmation before opening a link written by a user (see lib/linkGuard). */
export function ExternalLinkModal() {
  const { t } = useTranslation();
  const [request, setRequest] = useState<LinkConfirmation | null>(null);
  const [trust, setTrust] = useState(false);

  useEffect(() => {
    onLinkConfirmation((next) => {
      setTrust(false);
      setRequest(next);
    });
    return () => onLinkConfirmation(null);
  }, []);

  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') request.resolve(false, false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request]);

  if (!request) return null;
  const close = () => request.resolve(false, false);

  return createPortal(
    <div
      className="fixed inset-0 z-[150] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 select-none animate-in fade-in duration-200"
      onClick={close}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="external-link-title"
        className="relative w-full max-w-md bg-[#181a24] border border-[#2c3144] p-6 sm:p-7 shadow-[0_25px_70px_rgba(0,0,0,0.85)] animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />
        <button
          type="button"
          onClick={close}
          className="absolute top-4 right-4 text-[#717588] hover:text-white transition p-1 cursor-pointer"
          aria-label={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <ExternalLink className="w-5 h-5 text-[#00f59b]" />
            <h2
              id="external-link-title"
              className="font-['Space_Grotesk'] text-base font-bold text-white uppercase tracking-wider"
            >
              {t('externalLink.title')}
            </h2>
          </div>

          <p className="font-mono text-xs text-[#a1a4b6] leading-relaxed">
            <Trans
              i18nKey="externalLink.body"
              values={{ host: request.host }}
              components={{ host: <strong className="text-white" /> }}
            />
          </p>
          <div className="p-3 bg-[#13151f] border border-[#232736] font-mono text-[11px] text-[#a1a4b6] break-all select-text max-h-28 overflow-y-auto">
            {request.url}
          </div>

          <CyberCheckbox checked={trust} onChange={setTrust}>
            <span className="font-mono text-xs text-[#a1a4b6]">
              {t('externalLink.trust', { host: request.host })}
            </span>
          </CyberCheckbox>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={close}
              className="w-full sm:flex-1 clip-chamfer border border-[#2c3144] hover:border-[#3e4560] bg-[#1a1d29] hover:bg-[#222638] text-[#d6d8e2] font-mono text-xs py-2.5 transition cursor-pointer uppercase"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => request.resolve(true, trust)}
              className="w-full sm:flex-1 clip-chamfer bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs py-2.5 transition cursor-pointer uppercase flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              <span>{t('externalLink.open')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
