import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TooltipBubble } from './Tooltip';

/**
 * Replaces the browser's native tooltips (`title` attribute) with the app's tooltip.
 *
 * On hover, the `title` is removed so the native bubble does not show, then put back
 * when the pointer leaves the element: React stays in charge of the attribute.
 */

const DELAY = 80;
const GAP = 8;
const PAD = 8;
const SELECTOR = '[title]:not(svg *):not(svg):not(iframe)';

type Tip = { el: HTMLElement; text: string };

export function NativeTitleTooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [place, setPlace] = useState({
    top: 0,
    left: 0,
    position: 'top' as 'top' | 'bottom',
    arrow: 0,
  });
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Element whose title is set aside during the hover
    let held: { el: HTMLElement; text: string; observer: MutationObserver; label: boolean } | null =
      null;
    let shown: HTMLElement | null = null;

    const release = () => {
      if (!held) return;
      held.observer.disconnect();
      if (!held.el.hasAttribute('title')) held.el.setAttribute('title', held.text);
      if (held.label) held.el.removeAttribute('aria-label');
      held = null;
    };

    const hide = () => {
      clearTimeout(timer);
      shown = null;
      setTip(null);
    };

    const hold = (el: HTMLElement) => {
      if (held?.el === el) return;
      release();
      const text = el.getAttribute('title') ?? '';
      el.removeAttribute('title');
      // Without a title, the button would lose its name for screen readers
      const label = !!text && !el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby');
      if (label) el.setAttribute('aria-label', text);
      // If React changes the label during the hover, follow the new value
      const observer = new MutationObserver(() => {
        const next = el.getAttribute('title');
        if (next === null || !held) return;
        held.text = next;
        el.removeAttribute('title');
        if (held.label) el.setAttribute('aria-label', next);
        if (shown === el) setTip({ el, text: next });
      });
      observer.observe(el, { attributes: true, attributeFilter: ['title'] });
      held = { el, text, observer, label };
    };

    const enter = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return;
      const el =
        target.closest<HTMLElement>(SELECTOR) ??
        (held && held.el.contains(target) ? held.el : null);
      if (!el || el === shown) return;
      hold(el);
      const text = held?.text.trim();
      clearTimeout(timer);
      if (!text) {
        hide();
        return;
      }
      timer = setTimeout(() => {
        if (!el.isConnected || held?.el !== el) return;
        shown = el;
        setTip({ el, text });
      }, DELAY);
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') enter(e.target);
    };
    const onOut = (e: PointerEvent) => {
      if (!held) return;
      const to = e.relatedTarget;
      if (to instanceof Node && held.el.contains(to)) return;
      hide();
      release();
    };
    const onFocusIn = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(':focus-visible')) enter(e.target);
    };
    const onFocusOut = () => {
      hide();
      release();
    };
    // A click closes the bubble; the title stays removed while the pointer is on it
    const onDown = () => hide();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };

    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onFocusOut);
    return () => {
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onFocusOut);
      clearTimeout(timer);
      release();
    };
  }, []);

  // Placed above the element, or below if there is no room
  useLayoutEffect(() => {
    if (!tip) return;
    const update = () => {
      if (!tip.el.isConnected) {
        setTip(null);
        return;
      }
      const r = tip.el.getBoundingClientRect();
      const b = bubbleRef.current;
      const w = b?.offsetWidth ?? 120;
      const h = b?.offsetHeight ?? 32;
      let position: 'top' | 'bottom' = 'top';
      let top = r.top - h - GAP;
      if (top < PAD) {
        position = 'bottom';
        top = r.bottom + GAP;
      }
      top = Math.max(PAD, Math.min(top, window.innerHeight - h - PAD));
      const left = Math.max(PAD, Math.min(r.left + (r.width - w) / 2, window.innerWidth - w - PAD));
      const arrow = Math.max(10, Math.min(r.left + r.width / 2 - left, w - 10));
      setPlace((p) =>
        p.top === top && p.left === left && p.position === position && p.arrow === arrow
          ? p
          : { top, left, position, arrow },
      );
    };
    update();
    // Element removed from the page or moved (scroll, resize)
    const poll = setInterval(update, 250);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      clearInterval(poll);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <TooltipBubble
      key={tip.text}
      ref={bubbleRef}
      top={place.top}
      left={place.left}
      position={place.position}
      arrowOffset={place.arrow}
      wrap
    >
      {tip.text}
    </TooltipBubble>,
    document.body,
  );
}
