import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/** Keeps the button spinning a moment: an auto-submitted code would otherwise pass unnoticed. */
export const holdCodeCheck = () => new Promise((resolve) => setTimeout(resolve, 1000));

interface CodeInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  // Letters allowed too (e-mail change codes); digits only otherwise
  alphanumeric?: boolean;
  autoFocus?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

/**
 * One box per character. Pasting (or an OS autofill) spreads the code over the boxes,
 * and the last character submits the surrounding form, as if its button had been clicked.
 */
export default function CodeInput({
  value,
  onChange,
  length = 6,
  alphanumeric = false,
  autoFocus = false,
  inputRef,
}: CodeInputProps) {
  const { t } = useTranslation();
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const clean = (text: string) =>
    alphanumeric ? text.toUpperCase().replace(/[^A-Z0-9]/g, '') : text.replace(/\D/g, '');

  const focusBox = (index: number) => boxes.current[Math.min(index, length - 1)]?.focus();

  // The value stays contiguous: typing always lands in the first empty box
  const insert = (text: string) => {
    const next = (value + clean(text)).slice(0, length);
    onChange(next);
    focusBox(next.length);
  };

  // Submitted after the parent has stored the full value (its submit handler reads it),
  // only when it just became full: coming back to a filled code does not send it again
  const previous = useRef(value);
  useEffect(() => {
    if (value.length === length && previous.current.length !== length) {
      boxes.current[0]?.form?.requestSubmit();
    }
    previous.current = value;
  }, [value, length]);

  return (
    <div className="flex justify-center gap-2">
      {Array.from({ length }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
            if (i === 0 && inputRef) inputRef.current = el;
          }}
          type="text"
          inputMode={alphanumeric ? 'text' : 'numeric'}
          // Lets Safari/iOS offer a code received by SMS or Mail (digit codes only)
          autoComplete={i === 0 && !alphanumeric ? 'one-time-code' : 'off'}
          autoFocus={autoFocus && i === 0}
          aria-label={t(alphanumeric ? 'codeInput.char' : 'codeInput.digit', {
            index: i + 1,
            length,
          })}
          value={value[i] ?? ''}
          onFocus={() => {
            if (i !== Math.min(value.length, length - 1)) focusBox(value.length);
          }}
          onChange={(e) => {
            // Only the typed character(s), without the one already in a full last box
            const typed = e.target.value.slice(value[i] ? 1 : 0);
            if (typed) insert(typed);
          }}
          onPaste={(e) => {
            e.preventDefault();
            onChange(clean(e.clipboardData.getData('text')).slice(0, length));
            focusBox(length - 1);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Backspace') return;
            e.preventDefault();
            const next = value.slice(0, Math.max(0, value.length - 1));
            onChange(next);
            focusBox(next.length);
          }}
          spellCheck={false}
          className="w-full max-w-11 min-w-0 h-12 text-center bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] text-xl font-mono font-bold text-[#00f59b] uppercase outline-none transition focus:ring-1 focus:ring-[#00f59b] caret-transparent"
        />
      ))}
    </div>
  );
}
