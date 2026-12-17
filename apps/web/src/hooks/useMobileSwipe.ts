import React, { useEffect } from 'react';

interface MobileSwipeOptions {
  /** A modal is open: gestures are not intercepted */
  isModalOpen: boolean;
  hasActiveServer: boolean;
  isMobileNavOpen: boolean;
  setIsMobileNavOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isMobileMembersOpen: boolean;
  setIsMobileMembersOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

type DrawerKind = 'nav' | 'members';

const AXIS_LOCK_PX = 10; // distance before deciding: horizontal swipe or vertical scroll
const FLICK_PX = 45; // quick flick: minimum distance…
const FLICK_MS = 300; // …covered in less than this time
const BACKDROP_OPACITY = 0.75; // same veil as bg-black/75

/** Drawer actually overlaid (phone): in the fixed layout, it is static on large screens. */
function drawerEl(kind: DrawerKind): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`[data-drawer="${kind}"]`);
  return el && getComputedStyle(el).position === 'fixed' ? el : null;
}

/** The touch starts in an area that scrolls horizontally (tabs, code): leave it alone. */
function inHorizontalScroller(target: HTMLElement | null): boolean {
  for (let el = target; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 2) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

/**
 * Mobile touch gestures: swiping right opens the menu (or closes the members), swiping left
 * opens the members (or closes the menu). The drawer follows the finger during the gesture; on release it
 * opens if it is more than halfway out or if the gesture was quick.
 */
export function useMobileSwipe({
  isModalOpen,
  hasActiveServer,
  isMobileNavOpen,
  setIsMobileNavOpen,
  isMobileMembersOpen,
  setIsMobileMembersOpen,
}: MobileSwipeOptions) {
  useEffect(() => {
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let tracking = false;
    let axis: 'x' | 'y' | null = null;
    // Gesture in progress: drawer being moved, opening or closing, width, veil
    let drag: {
      kind: DrawerKind;
      el: HTMLElement;
      opening: boolean;
      width: number;
      backdrop: HTMLElement | null;
      tempBackdrop: boolean;
    } | null = null;
    let lastProgress = 0;

    const sign = (kind: DrawerKind) => (kind === 'nav' ? -1 : 1); // side the drawer comes from

    const setOpen = (kind: DrawerKind, open: boolean) =>
      kind === 'nav' ? setIsMobileNavOpen(open) : setIsMobileMembersOpen(open);

    const begin = (kind: DrawerKind, opening: boolean): boolean => {
      const el = drawerEl(kind);
      if (!el) return false;
      let backdrop = document.querySelector<HTMLElement>(`[data-drawer-backdrop="${kind}"]`);
      let tempBackdrop = false;
      if (!backdrop) {
        // Opening: temporary veil, replaced by the real one at the end of the gesture
        backdrop = document.createElement('div');
        backdrop.style.cssText = `position:fixed;inset:0;z-index:40;background:#000;opacity:0;pointer-events:none`;
        document.body.appendChild(backdrop);
        tempBackdrop = true;
      }
      el.style.transition = 'none';
      backdrop.style.transition = 'none';
      drag = { kind, el, opening, width: el.offsetWidth, backdrop, tempBackdrop };
      return true;
    };

    /** progress: 0 = closed, 1 = open */
    const render = (progress: number) => {
      if (!drag) return;
      lastProgress = Math.min(1, Math.max(0, progress));
      const offset = (1 - lastProgress) * drag.width * sign(drag.kind);
      // Tailwind 4 positions the drawer with the "translate" property (not "transform")
      drag.el.style.translate = `${offset}px 0`;
      if (drag.backdrop)
        drag.backdrop.style.opacity = String(
          lastProgress * (drag.tempBackdrop ? BACKDROP_OPACITY : 1),
        );
    };

    const finish = (open: boolean) => {
      if (!drag) return;
      const { kind, el, width, backdrop, tempBackdrop } = drag;
      drag = null;
      // Animate to the final position, then hand back to the classes (React state)
      el.style.transition = 'translate 220ms ease-out';
      el.style.translate = `${open ? 0 : width * sign(kind)}px 0`;
      if (backdrop) {
        backdrop.style.transition = 'opacity 220ms ease-out';
        // Temporary veil: it fades out while the real veil (open state) appears
        backdrop.style.opacity = open && !tempBackdrop ? '1' : '0';
      }
      setOpen(kind, open);
      window.setTimeout(() => {
        el.style.transition = '';
        el.style.translate = '';
        if (backdrop) {
          backdrop.style.transition = '';
          backdrop.style.opacity = '';
          if (tempBackdrop) backdrop.remove();
        }
      }, 240);
    };

    const handleTouchStart = (e: TouchEvent) => {
      tracking = false;
      if (e.touches.length !== 1 || isModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (inHorizontalScroller(target)) return;
      const touch = e.touches[0]!;
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = performance.now();
      axis = null;
      tracking = true;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!tracking) return;
      const touch = e.touches[0];
      if (!touch) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (!axis) {
        if (Math.abs(dx) < AXIS_LOCK_PX && Math.abs(dy) < AXIS_LOCK_PX) return;
        axis = Math.abs(dx) > Math.abs(dy) * 1.25 ? 'x' : 'y';
        if (axis === 'y') {
          tracking = false;
          return;
        }
        // Quel tiroir bouge ?
        let ok: boolean;
        if (isMobileNavOpen) ok = dx < 0 && begin('nav', false);
        else if (isMobileMembersOpen) ok = dx > 0 && begin('members', false);
        else if (dx > 0) ok = startX < window.innerWidth * 0.85 && begin('nav', true);
        else ok = hasActiveServer && begin('members', true);
        if (!ok) {
          tracking = false;
          return;
        }
      }

      if (!drag) return;
      const moved = Math.abs(dx) / drag.width;
      render(drag.opening ? moved : 1 - moved);
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      if (!drag) return;
      const touch = e.changedTouches[0];
      const dx = touch ? touch.clientX - startX : 0;
      const flick = Math.abs(dx) > FLICK_PX && performance.now() - startTime < FLICK_MS;
      // Quick gesture: follow its direction; otherwise decide at the halfway point
      finish(flick ? drag.opening : lastProgress > 0.5);
    };

    const handleTouchCancel = () => {
      tracking = false;
      if (drag) finish(!drag.opening);
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [
    isMobileNavOpen,
    isMobileMembersOpen,
    hasActiveServer,
    isModalOpen,
    setIsMobileNavOpen,
    setIsMobileMembersOpen,
  ]);
}
