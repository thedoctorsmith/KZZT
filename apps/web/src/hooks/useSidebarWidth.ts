import React, { useCallback, useEffect, useRef, useState } from 'react';

// Size constants for the resizable side panel (channels / DMs)
const SIDEBAR_STORAGE_KEY = 'kzzt_sidebar_width';
const MIN_SIDEBAR_WIDTH = 220; // Minimum width
const MAX_SIDEBAR_WIDTH = 350; // Default maximum width
const DEFAULT_SIDEBAR_WIDTH = 350;

/**
 * Width of the side panel (channels / DMs): resized with the mouse, double-click to
 * switch between the two extreme widths, saved per user in localStorage.
 */
export function useSidebarWidth(userId: string | undefined) {
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return DEFAULT_SIDEBAR_WIDTH;
    try {
      const userKey = userId ? `${SIDEBAR_STORAGE_KEY}_${userId}` : null;
      const saved =
        (userKey && localStorage.getItem(userKey)) || localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= MIN_SIDEBAR_WIDTH && parsed <= MAX_SIDEBAR_WIDTH) {
          return parsed;
        }
      }
    } catch {}
    return DEFAULT_SIDEBAR_WIDTH;
  });

  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const secondarySidebarRef = useRef<HTMLElement>(null);
  const sidebarWidthRef = useRef(sidebarWidth);
  sidebarWidthRef.current = sidebarWidth;

  // Sync the panel width saved for the active user account
  useEffect(() => {
    if (!userId) return;
    try {
      const userKey = `${SIDEBAR_STORAGE_KEY}_${userId}`;
      const saved = localStorage.getItem(userKey) || localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= MIN_SIDEBAR_WIDTH && parsed <= MAX_SIDEBAR_WIDTH) {
          setSidebarWidth(parsed);
          sidebarWidthRef.current = parsed;
          if (secondarySidebarRef.current) {
            secondarySidebarRef.current.style.setProperty('--sidebar-width', `${parsed}px`);
          }
        }
      }
    } catch {}
  }, [userId]);

  const handleStartResizeSidebar = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsResizingSidebar(true);

      const startX = e.clientX;
      const startWidth = sidebarWidthRef.current;
      let currentWidth = startWidth;
      let rafId: number | null = null;

      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMouseMove = (moveEvent: MouseEvent) => {
        const deltaX = moveEvent.clientX - startX;
        const newWidth = Math.min(
          MAX_SIDEBAR_WIDTH,
          Math.max(MIN_SIDEBAR_WIDTH, Math.round(startWidth + deltaX)),
        );
        currentWidth = newWidth;

        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          if (secondarySidebarRef.current) {
            secondarySidebarRef.current.style.setProperty('--sidebar-width', `${newWidth}px`);
          }
        });
      };

      const onMouseUp = () => {
        if (rafId) cancelAnimationFrame(rafId);
        setIsResizingSidebar(false);
        setSidebarWidth(currentWidth);
        try {
          localStorage.setItem(SIDEBAR_STORAGE_KEY, String(currentWidth));
          if (userId) {
            localStorage.setItem(`${SIDEBAR_STORAGE_KEY}_${userId}`, String(currentWidth));
          }
        } catch {}

        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [userId],
  );

  const handleResetSidebarWidth = useCallback(() => {
    const targetWidth =
      sidebarWidthRef.current === MAX_SIDEBAR_WIDTH ? MIN_SIDEBAR_WIDTH : MAX_SIDEBAR_WIDTH;
    setSidebarWidth(targetWidth);
    if (secondarySidebarRef.current) {
      secondarySidebarRef.current.style.setProperty('--sidebar-width', `${targetWidth}px`);
    }
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(targetWidth));
      if (userId) {
        localStorage.setItem(`${SIDEBAR_STORAGE_KEY}_${userId}`, String(targetWidth));
      }
    } catch {}
  }, [userId]);

  return {
    sidebarWidth,
    isResizingSidebar,
    secondarySidebarRef,
    handleStartResizeSidebar,
    handleResetSidebarWidth,
  };
}
