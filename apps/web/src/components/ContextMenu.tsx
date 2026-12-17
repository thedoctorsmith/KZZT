import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface ContextMenuItem {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  /** Sensitive (report) or destructive (delete) action: colored on hover */
  tone?: 'warning' | 'danger';
  /** Label of the second click: the action only runs after confirmation */
  confirmLabel?: string;
}

export interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuItem[];
}

const ITEM_TONES = {
  default:
    'text-[#9ea1b2] hover:text-[#00f59b] hover:bg-[#00f59b]/10 hover:border-[#00f59b]/30 focus-visible:text-[#00f59b] focus-visible:bg-[#00f59b]/10',
  warning:
    'text-[#9ea1b2] hover:text-amber-400 hover:bg-amber-400/10 hover:border-amber-400/30 focus-visible:text-amber-400 focus-visible:bg-amber-400/10',
  danger:
    'text-[#9ea1b2] hover:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/30 focus-visible:text-rose-400 focus-visible:bg-rose-500/10',
};
const ICON_TONES = {
  default: 'text-[#00f59b]',
  warning: 'text-amber-400',
  danger: 'text-rose-400',
};

/** Right-click menu, styled like the composer's "+" menu. */
export function ContextMenu({ menu, onClose }: { menu: ContextMenuState; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: menu.x, top: menu.y });
  const [confirming, setConfirming] = useState<number | null>(null);

  // Stays fully on screen (click near an edge); focus goes to the menu (arrows move through the actions)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const margin = 8;
    // Real size (offset*): getBoundingClientRect would measure the menu shrunk by the opening animation
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    setPos({
      left: Math.max(margin, Math.min(menu.x, window.innerWidth - width - margin)),
      top: Math.max(margin, Math.min(menu.y, window.innerHeight - height - margin)),
    });
    el.focus({ preventScroll: true });
  }, [menu]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const step = e.key === 'ArrowDown' ? 1 : -1;
        const next =
          i === -1
            ? step === 1
              ? 0
              : buttons.length - 1
            : (i + step + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    // A list scrolls: the menu does not follow its element, so close it
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.left, top: pos.top }}
      className="fixed z-[120] outline-none w-max min-w-56 max-w-[min(20rem,calc(100vw-16px))] bg-[#1a1d29] border border-[#2c3144] shadow-[0_15px_40px_rgba(0,0,0,0.85)] p-1.5 animate-tooltip"
    >
      {/* Small neon top accent */}
      <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />
      {menu.items.map((item, i) => {
        const isConfirming = confirming === i;
        const tone = item.tone ?? 'default';
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            onClick={() => {
              if (item.confirmLabel && !isConfirming) {
                setConfirming(i);
                return;
              }
              onClose();
              item.onSelect();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-mono uppercase tracking-wider border transition-all text-left cursor-pointer outline-none group ${
              isConfirming
                ? 'bg-amber-400 border-amber-400 text-black'
                : `border-transparent ${ITEM_TONES[tone]}`
            }`}
          >
            <Icon
              className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${isConfirming ? 'text-black' : ICON_TONES[tone]}`}
            />
            <span className="font-semibold tracking-wide truncate">
              {isConfirming ? item.confirmLabel : item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
