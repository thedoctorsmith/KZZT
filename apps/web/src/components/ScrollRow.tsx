import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * Horizontally scrolling row (tabs): green position bar under the row and a "more"
 * arrow on the right while at the start. Tapping the arrow scrolls to the end.
 * The bar is drawn here: iOS Safari never shows scrollbars.
 */
export function ScrollRow({
  children,
  className = '',
  innerClassName = '',
  arrowClassName = 'bg-[#151821]',
}: {
  children: ReactNode;
  /** Container classes (width, margins) */
  className?: string;
  /** Classes of the scrolling row (flex, gap, text…) */
  innerClassName?: string;
  /** Arrow background (same color as the background behind the row) */
  arrowClassName?: string;
}) {
  const { t } = useTranslation();
  const rowRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState({
    overflow: false,
    atStart: true,
    thumbLeft: 0,
    thumbWidth: 100,
  });

  const measure = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const overflow = max > 2;
    const thumbWidth = overflow ? (el.clientWidth / el.scrollWidth) * 100 : 100;
    const thumbLeft = overflow ? (el.scrollLeft / max) * (100 - thumbWidth) : 0;
    setMetrics((prev) => {
      const next = { overflow, atStart: el.scrollLeft <= 4, thumbLeft, thumbWidth };
      return prev.overflow === next.overflow &&
        prev.atStart === next.atStart &&
        Math.abs(prev.thumbLeft - next.thumbLeft) < 0.5 &&
        Math.abs(prev.thumbWidth - next.thumbWidth) < 0.5
        ? prev
        : next;
    });
  }, []);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    Array.from(el.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [measure, children]);

  return (
    <div className={`relative min-w-0 ${className}`}>
      <div
        ref={rowRef}
        onScroll={measure}
        className={`overflow-x-auto no-scrollbar ${innerClassName}`}
      >
        {children}
      </div>

      {metrics.overflow && (
        <>
          {/* Scroll position (green bar) */}
          <div
            className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#262a39] pointer-events-none"
            aria-hidden="true"
          >
            <div
              className="absolute top-0 h-full bg-[#00f59b] shadow-[0_0_6px_rgba(var(--theme-color-rgb,0,245,155),0.6)]"
              style={{ left: `${metrics.thumbLeft}%`, width: `${metrics.thumbWidth}%` }}
            />
          </div>

          {/* "More" arrow: visible at the start of the row */}
          {metrics.atStart && (
            <button
              type="button"
              onClick={() =>
                rowRef.current?.scrollTo({ left: rowRef.current.scrollWidth, behavior: 'smooth' })
              }
              className={`absolute right-0 top-0 bottom-[2px] w-9 flex items-center justify-end pr-1 text-[#00f59b] cursor-pointer touch-manipulation ${arrowClassName}`}
              style={{
                maskImage: 'linear-gradient(to right, transparent, black 45%)',
                WebkitMaskImage: 'linear-gradient(to right, transparent, black 45%)',
              }}
              title={t('scrollRow.seeMore')}
              aria-label={t('scrollRow.seeMore')}
            >
              <ChevronRight className="w-5 h-5 animate-pulse" />
            </button>
          )}
        </>
      )}
    </div>
  );
}
