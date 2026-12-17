import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Smile } from 'lucide-react';
import { EMOJI_CATEGORIES } from '../data/emojis';
import { useTranslation } from 'react-i18next';

export type PickerTab = 'emoji' | 'gif';

// Faces only: recognizable at small sizes, and in the spirit of the button
const HOVER_EMOJIS = EMOJI_CATEGORIES.find((c) => c.id === 'smileys')?.emojis.map(
  (e) => e.emoji,
) ?? ['😀'];
const HOVER_INTERVAL_MS = 600;

const buttonClass = (active: boolean) =>
  `w-11 h-11 flex items-center justify-center transition cursor-pointer touch-manipulation shrink-0 ${
    active
      ? 'text-[#00f59b] bg-[#00f59b]/15 border border-[#00f59b]/40 shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.3)]'
      : 'text-[#717588] hover:text-[#00f59b]'
  }`;

function randomEmoji(previous: string | null) {
  let next = previous;
  while (next === previous && HOVER_EMOJIS.length > 1) {
    next = HOVER_EMOJIS[Math.floor(Math.random() * HOVER_EMOJIS.length)]!;
  }
  return next ?? HOVER_EMOJIS[0]!;
}

/**
 * GIF and emoji buttons of the composer: each opens the same picker on its tab.
 * On mouse hover, the emoji icon gives way to a random emoji, renewed every 600 ms.
 */
export function ComposerPickerButtons({
  isOpen,
  tab,
  onToggle,
}: {
  isOpen: boolean;
  tab: PickerTab;
  /** Opens the picker on this tab, or closes it if it is already there */
  onToggle: (tab: PickerTab) => void;
}) {
  const { t } = useTranslation();
  const [hoverEmoji, setHoverEmoji] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopHover = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setHoverEmoji(null);
  };
  useEffect(() => stopHover, []);

  const startHover = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || timerRef.current) return; // not on touch: no "hover" to stop
    setHoverEmoji((prev) => randomEmoji(prev));
    timerRef.current = setInterval(
      () => setHoverEmoji((prev) => randomEmoji(prev)),
      HOVER_INTERVAL_MS,
    );
  };

  const emojiActive = isOpen && tab === 'emoji';
  const gifActive = isOpen && tab === 'gif';

  return (
    // Grouped without a gap: the composer bar's spacing only applies around the pair
    <div className="flex items-center shrink-0">
      <button
        type="button"
        data-picker-toggle
        onClick={() => onToggle('gif')}
        className={buttonClass(gifActive)}
        aria-label="GIF"
      >
        <span className="w-6 h-6 flex items-center justify-center font-mono text-[9px] font-bold leading-none border border-current rounded-xs">
          GIF
        </span>
      </button>
      <button
        type="button"
        data-picker-toggle
        onClick={() => onToggle('emoji')}
        onPointerEnter={startHover}
        onPointerLeave={stopHover}
        className={buttonClass(emojiActive)}
        aria-label={t('composerPickerButtons.emojis')}
      >
        {hoverEmoji ? (
          <span
            key={hoverEmoji}
            className="emoji-pop text-[19px] leading-none select-none"
            aria-hidden="true"
          >
            {hoverEmoji}
          </span>
        ) : (
          <Smile className="w-5 h-5" />
        )}
      </button>
    </div>
  );
}
