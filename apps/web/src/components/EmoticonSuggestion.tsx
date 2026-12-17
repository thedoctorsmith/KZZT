import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { EmoticonMatch } from '../lib/emoticons';
import { TooltipBubble } from './Tooltip';
import { useTranslation } from 'react-i18next';

// Styles that decide where each character lands in the textarea (copied onto an invisible layer)
const MIRRORED_STYLES = [
  'boxSizing',
  'width',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderStyle',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'letterSpacing',
  'lineHeight',
  'textTransform',
  'tabSize',
  'wordBreak',
  'overflowWrap',
] as const;

/** On-screen position (center, top) of the start→end text in the textarea. */
function textAnchor(el: HTMLTextAreaElement, start: number, end: number) {
  const computed = getComputedStyle(el);
  const mirror = document.createElement('div');
  for (const prop of MIRRORED_STYLES) mirror.style[prop] = computed[prop];
  Object.assign(mirror.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    visibility: 'hidden',
    whiteSpace: 'pre-wrap',
  });
  mirror.textContent = el.value.slice(0, start);
  const span = document.createElement('span');
  span.textContent = el.value.slice(start, end);
  mirror.appendChild(span);
  document.body.appendChild(mirror);
  const rect = el.getBoundingClientRect();
  const x = rect.left + span.offsetLeft + span.offsetWidth / 2 - el.scrollLeft;
  const y = rect.top + span.offsetTop - el.scrollTop;
  mirror.remove();
  return { x, y };
}

interface EmoticonSuggestionProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  suggestion: EmoticonMatch | null;
  onAccept: () => void;
}

/** Clickable bubble above the typed smiley, offering the matching emoji. */
export function EmoticonSuggestion({ inputRef, suggestion, onAccept }: EmoticonSuggestionProps) {
  const { t } = useTranslation();
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; arrow: number } | null>(null);

  useLayoutEffect(() => {
    const input = inputRef.current;
    const bubble = bubbleRef.current;
    if (!suggestion || !input || !bubble) return setCoords(null);
    const { x, y } = textAnchor(input, suggestion.start, suggestion.end);
    const padding = 8;
    const left = Math.max(
      padding,
      Math.min(x - bubble.offsetWidth / 2, window.innerWidth - bubble.offsetWidth - padding),
    );
    setCoords({ top: Math.max(padding, y - bubble.offsetHeight - 6), left, arrow: x - left });
  }, [suggestion, inputRef]);

  if (!suggestion) return null;
  return createPortal(
    <TooltipBubble
      ref={bubbleRef}
      top={coords?.top ?? -9999}
      left={coords?.left ?? -9999}
      position="top"
      arrowOffset={coords?.arrow ?? 0}
      shortcut="TAB"
    >
      <button
        type="button"
        aria-label={t('emoticonSuggestion.replaceWith', { emoji: suggestion.emoji })}
        onMouseDown={(e) => {
          e.preventDefault();
          onAccept();
        }}
        className="pointer-events-auto cursor-pointer text-lg leading-none transition-transform hover:scale-125 focus-visible:outline-none"
      >
        {suggestion.emoji}
      </button>
    </TooltipBubble>,
    document.body,
  );
}
