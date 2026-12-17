import { useState, type KeyboardEvent, type RefObject } from 'react';
import { emoticonAt, type EmoticonMatch } from '../lib/emoticons';

/**
 * Emoji suggestion when a text smiley (":)", "<3") is typed.
 * Click or Tab: the smiley is replaced; Escape, arrows or the next keystroke: it stays as is.
 */
export function useEmoticonSuggestion(
  inputRef: RefObject<HTMLTextAreaElement | null>,
  value: string,
  setValue: (value: string) => void,
) {
  const [pending, setSuggestion] = useState<EmoticonMatch | null>(null);
  // Text cleared or changed elsewhere (sent, channel switch): the bubble goes away by itself
  const suggestion =
    pending && emoticonAt(value, pending.end)?.start === pending.start ? pending : null;

  const update = (text: string, caret: number) => setSuggestion(emoticonAt(text, caret));
  const dismiss = () => setSuggestion(null);

  const accept = () => {
    const input = inputRef.current;
    if (!suggestion || !input) return;
    const { start, end, emoji } = suggestion;
    setValue(input.value.slice(0, start) + emoji + input.value.slice(end));
    setSuggestion(null);
    const caret = start + emoji.length;
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  };

  /** Call at the top of onKeyDown: true if the key was consumed. */
  const handleKeyDown = (e: KeyboardEvent) => {
    if (!suggestion) return false;
    if (e.key === 'Tab') {
      e.preventDefault();
      accept();
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      dismiss();
      return true;
    }
    if (e.key.startsWith('Arrow')) dismiss();
    return false;
  };

  return { suggestion, update, dismiss, accept, handleKeyDown };
}
