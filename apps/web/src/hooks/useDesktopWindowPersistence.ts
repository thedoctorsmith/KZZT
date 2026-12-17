import { useEffect } from 'react';

const WINDOW_DIMENSIONS_KEY = 'kzzt_window_dimensions';

/** Restores and automatically saves the desktop app's window size (Tauri). */
export function useDesktopWindowPersistence(userId: string | undefined) {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isTauri = '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
    if (!isTauri) return;

    let unlistenResize: (() => void) | null = null;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    async function initDesktopWindowPersistence() {
      try {
        const { getCurrentWindow, LogicalSize } = await import('@tauri-apps/api/window');
        const appWindow = getCurrentWindow();

        // Restore the geometry saved for the user
        const userDimKey = userId ? `${WINDOW_DIMENSIONS_KEY}_${userId}` : null;
        const savedDimensions =
          (userDimKey && localStorage.getItem(userDimKey)) ||
          localStorage.getItem(WINDOW_DIMENSIONS_KEY);
        if (savedDimensions) {
          try {
            const parsed = JSON.parse(savedDimensions);
            if (parsed.isMaximized) {
              await appWindow.maximize();
            } else if (
              parsed.width &&
              parsed.height &&
              parsed.width >= 800 &&
              parsed.height >= 500
            ) {
              await appWindow.setSize(new LogicalSize(parsed.width, parsed.height));
            }
          } catch {}
        }

        // Listen for resizes and save
        const saveDimensions = async () => {
          try {
            const isMax = await appWindow.isMaximized();
            if (isMax) {
              const payload = JSON.stringify({ isMaximized: true });
              localStorage.setItem(WINDOW_DIMENSIONS_KEY, payload);
              if (userId) {
                localStorage.setItem(`${WINDOW_DIMENSIONS_KEY}_${userId}`, payload);
              }
            } else {
              const size = await appWindow.innerSize();
              const factor = await appWindow.scaleFactor();
              const width = Math.round(size.width / factor);
              const height = Math.round(size.height / factor);
              if (width >= 800 && height >= 500) {
                const payload = JSON.stringify({ width, height, isMaximized: false });
                localStorage.setItem(WINDOW_DIMENSIONS_KEY, payload);
                if (userId) {
                  localStorage.setItem(`${WINDOW_DIMENSIONS_KEY}_${userId}`, payload);
                }
              }
            }
          } catch {}
        };

        const unlisten = await appWindow.onResized(() => {
          if (resizeTimer) clearTimeout(resizeTimer);
          resizeTimer = setTimeout(saveDimensions, 300);
        });
        unlistenResize = unlisten;
      } catch (err) {
        console.debug('[WindowPersistence] Non disponible :', err);
      }
    }

    initDesktopWindowPersistence();

    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      if (unlistenResize) unlistenResize();
    };
  }, [userId]);
}
