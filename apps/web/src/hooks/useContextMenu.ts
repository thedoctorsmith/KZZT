import { useCallback, useState } from 'react';
import type React from 'react';
import type { ContextMenuItem, ContextMenuState } from '../components/ContextMenu';

/**
 * Right-click menu. The system menu stays where it is useful: selected text (copy) and input
 * areas (paste, spell check); everywhere else, useSuppressNativeContextMenu hides it.
 */
export function useContextMenu() {
  const [menu, setMenu] = useState<ContextMenuState | null>(null);

  const openContextMenu = useCallback((e: React.MouseEvent, items: ContextMenuItem[]) => {
    if (!items.length) return;
    if (window.getSelection()?.toString().trim()) return;
    if ((e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return;
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, items });
  }, []);

  const closeContextMenu = useCallback(() => setMenu(null), []);

  return { contextMenu: menu, openContextMenu, closeContextMenu };
}
