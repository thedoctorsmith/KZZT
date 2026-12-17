import { useEffect, useRef } from 'react';
import { matchShortcut, type ShortcutId } from '../lib/shortcuts';

/**
 * Single listener for the app's keyboard shortcuts (list in lib/shortcuts.ts).
 * `handle` returns false when the action does not apply: the key then keeps its normal effect.
 */
export function useAppShortcuts(handle: (id: ShortcutId) => boolean | void) {
  const handleRef = useRef(handle);
  handleRef.current = handle;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const def = matchShortcut(e);
      if (!def) return;
      if (handleRef.current(def.id) === false) return;
      e.preventDefault();
      e.stopPropagation();
    };
    // Capture phase: runs before the input area (Alt+↑ would move the cursor there)
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
