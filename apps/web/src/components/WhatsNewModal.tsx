import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { WhatsNewEntry } from '../lib/whatsNew';
import { useTranslation } from 'react-i18next';

const SLIDE_MS = 6000;

/**
 * "Nouveauté" modal: after an update, presents what the version brings (carousel of
 * screenshots + explanation). Scrolls if the content is taller than the window.
 */
export function WhatsNewModal({ entry, onClose }: { entry: WhatsNewEntry; onClose: () => void }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  // Autoplay paused on hover or after manual keyboard navigation
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0); // restarts the timer after a navigation
  const closeRef = useRef<HTMLButtonElement>(null);
  const swipeStart = useRef<number | null>(null);
  const count = entry.slides.length;
  const reduced =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const go = useCallback(
    (i: number) => {
      setIndex(((i % count) + count) % count);
      setCycle((c) => c + 1);
    },
    [count],
  );

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  // Autoplay
  useEffect(() => {
    if (paused || reduced || count < 2) return;
    const timer = setTimeout(() => go(index + 1), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, paused, reduced, count, cycle, go]);

  // Keyboard: arrows for the screenshots, Escape to close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, go, onClose]);

  const slide = entry.slides[index]!;
  const navBtn =
    'absolute top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center bg-[#11131a]/85 border border-[#2c3144] text-[#d3d5de] hover:text-[#00f59b] hover:border-[#00f59b]/50 transition opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00f59b]';

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start md:items-center-safe justify-center overflow-y-auto bg-black/60 backdrop-blur-[2px] p-4 animate-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="relative w-full max-w-[980px] bg-[#1a1d29] border border-[#2c3144] text-white shadow-[0_24px_64px_rgba(0,0,0,0.7),0_0_24px_rgba(var(--theme-color-rgb,0,245,155),0.06)] grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] animate-modal-content"
      >
        <span
          className="absolute inset-x-0 top-0 h-0.5 bg-[#00f59b] shadow-[0_0_12px_#00f59b]"
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="absolute z-[2] top-[22px] right-[22px] md:top-3 md:right-3 w-8 h-8 flex items-center justify-center text-[#6d7182] hover:text-white bg-[#11131a]/85 border border-[#2c3144] md:bg-transparent md:border-0 transition cursor-pointer "
        >
          <X className="w-[18px] h-[18px]" />
        </button>

        {/* Carrousel */}
        <div
          className="p-4 md:p-6 flex flex-col justify-center gap-3 border-b md:border-b-0 md:border-r border-[#262a39] min-w-0"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          <div
            className="group relative aspect-[16/10] max-w-full bg-[#0b0c12] border border-[#2c3144] overflow-hidden touch-pan-y"
            aria-roledescription="carrousel"
            aria-label={t('whatsNewModal.screenshotsOfTheNewFeature')}
            onPointerDown={(e) => {
              if (e.pointerType !== 'mouse') swipeStart.current = e.clientX;
            }}
            onPointerUp={(e) => {
              if (swipeStart.current === null) return;
              const dx = e.clientX - swipeStart.current;
              swipeStart.current = null;
              if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
            }}
          >
            <div
              className="flex h-full transition-transform duration-[450ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
              style={{ transform: `translateX(${-index * 100}%)` }}
            >
              {entry.slides.map((s, i) => (
                <figure
                  key={s.src}
                  className="m-0 shrink-0 basis-full h-full"
                  aria-roledescription="diapositive"
                  aria-label={t('whatsNewModal.of', { v1: i + 1, count })}
                  aria-hidden={i !== index}
                >
                  <img
                    src={s.src}
                    alt={s.alt}
                    draggable={false}
                    className="w-full h-full object-cover object-left-top select-none block"
                  />
                </figure>
              ))}
            </div>
            {count > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => go(index - 1)}
                  aria-label={t('help.prevShot')}
                  className={`${navBtn} left-2.5`}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => go(index + 1)}
                  aria-label={t('help.nextShot')}
                  className={`${navBtn} right-2.5`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
          <div className="flex items-center justify-between gap-3">
            <p
              className="font-mono text-[11px] uppercase tracking-[0.03em] text-[#717588] min-w-0"
              aria-live="polite"
            >
              <b className="text-[#00f59b] font-medium">{String(index + 1).padStart(2, '0')}</b> //{' '}
              {slide.caption}
            </p>
            {count > 1 && (
              <div
                className="flex gap-1.5 shrink-0"
                role="group"
                aria-label={t('whatsNewModal.pickAScreenshot')}
              >
                {entry.slides.map((s, i) => {
                  const current = i === index;
                  return (
                    <button
                      key={s.src}
                      type="button"
                      onClick={() => go(i)}
                      aria-label={t('whatsNewModal.screenshot', { v1: i + 1, caption: s.caption })}
                      aria-current={current}
                      className={`relative h-[3px] p-0 overflow-hidden cursor-pointer transition-[width] focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[#00f59b] ${
                        current
                          ? 'w-8 bg-[#00f59b]/35 shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.35)]'
                          : 'w-[18px] bg-[#2c3144] hover:bg-[#3a4058]'
                      }`}
                    >
                      {current && (
                        <span
                          key={cycle}
                          className="absolute inset-0 bg-[#00f59b] origin-left"
                          style={
                            paused || reduced
                              ? undefined
                              : {
                                  transform: 'scaleX(0)',
                                  animation: `whatsNewFill ${SLIDE_MS}ms linear forwards`,
                                }
                          }
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Texte */}
        <div className="px-4 pt-5 pb-4 md:px-6 md:pt-7 md:pb-6 flex flex-col gap-4 min-w-0">
          <div className="flex items-center gap-2 font-mono text-[9px] tracking-[0.08em] uppercase text-[#00f59b]">
            <span>
              {t('whatsNewModal.new')} {entry.label}
            </span>
            <span className="border border-[#00f59b]/30 bg-[#00f59b]/10 px-1.5 py-0.5 font-bold text-[10px]">
              V{entry.version}
            </span>
          </div>
          <h2
            id="whats-new-title"
            className="font-['Space_Grotesk'] font-bold text-[22px] md:text-[26px] leading-[1.1] uppercase tracking-[0.01em] [text-wrap:balance]"
          >
            {entry.title}
          </h2>
          <p className="text-[13px] leading-relaxed text-[#d3d5de]">{entry.lead}</p>
          {entry.points.length > 0 && (
            <ul className="flex flex-col gap-2.5">
              {entry.points.map((p) => (
                <li
                  key={p.text}
                  className="grid grid-cols-[14px_1fr] gap-2 text-xs leading-normal text-[#8c90a4]"
                >
                  <span
                    className="font-mono text-[11px] text-[#00f59b] leading-[1.6]"
                    aria-hidden="true"
                  >
                    &gt;
                  </span>
                  <span>
                    {p.strong && <b className="text-white font-semibold">{p.strong}</b>} {p.text}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {entry.note && (
            <p className="font-mono text-[10px] leading-relaxed text-[#585c6d] border-t border-[#262a39] pt-3">
              // {entry.note}
            </p>
          )}
          <div className="mt-auto pt-1 flex md:justify-end">
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className="clip-chamfer-sm w-full md:w-auto inline-flex items-center justify-center gap-2 h-11 px-5 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-[0.04em] transition neon-glow cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[#00f59b]"
            >
              <span>{t('whatsNewModal.letsGo')}</span>
            </button>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}
