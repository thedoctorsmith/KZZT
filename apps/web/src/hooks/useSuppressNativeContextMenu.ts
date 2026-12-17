import { useEffect } from 'react';

/**
 * No browser menu in the app (including the desktop app's "Reload"): only our right-click
 * menus show. Useful exceptions: input areas (paste, spell check) and selected text (copy).
 */
export function useSuppressNativeContextMenu() {
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]'))
        return;
      if (window.getSelection()?.toString().trim()) return;
      e.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu);
    return () => document.removeEventListener('contextmenu', onContextMenu);
  }, []);
}
