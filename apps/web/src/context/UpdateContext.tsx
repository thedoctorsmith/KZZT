import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { useToast } from './ToastContext';
import { socket } from '../lib/socket';
import { soundEffects } from '../lib/soundEffects';
import { openExternalUrl } from '../lib/openExternal';
import { isNewerSemver } from '../lib/semver';
import {
  isWhatsNewSeen,
  lastLaunchedVersion,
  loadWhatsNew,
  markWhatsNewSeen,
  rememberLaunchedVersion,
  type WhatsNewEntry,
} from '../lib/whatsNew';
import { WhatsNewModal } from '../components/WhatsNewModal';
import { useAuth } from './AuthContext';
import { LEGAL_VERSION } from '@kzzt/shared';
import { relaunchDesktopApp } from '../lib/desktopRelaunch';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

interface UpdateContextValue {
  isUpdateAvailable: boolean;
  updateVersion: string | null;
  updateNotes: string | null;
  isToastDismissed: boolean;
  isUpdating: boolean;
  updateStatusText: string | null;
  triggerUpdate: () => Promise<void>;
  dismissToast: () => void;
  checkUpdate: () => Promise<boolean>;
  /** Update button (left column): reopens the release notes if there are any, otherwise updates. */
  requestUpdate: () => void;
}

const UpdateContext = createContext<UpdateContextValue | undefined>(undefined);

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');
export const CURRENT_APP_VERSION = '1.0.0';

/**
 * Minimum safe version of the desktop app (Tauri binary). Older versions
 * expose dangerous native commands and cannot update themselves:
 * their users are asked to reinstall KZZT.
 */
const MIN_SAFE_DESKTOP_VERSION = '0.1.39';
const REINSTALL_DISMISSED_KEY = 'kzzt_dismissed_desktop_reinstall';

function getInstallerPlatform(): 'macos' | 'windows' | 'linux' {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('windows')) return 'windows';
  if (ua.includes('mac os') || ua.includes('macintosh')) return 'macos';
  return 'linux';
}

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { toast, removeToast } = useToast();
  const [isUpdateAvailable, setIsUpdateAvailable] = useState<boolean>(false);
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [updateNotes, setUpdateNotes] = useState<string | null>(null);
  const [isToastDismissed, setIsToastDismissed] = useState<boolean>(false);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [updateStatusText, setUpdateStatusText] = useState<string | null>(null);
  const [isReloadingTransition, setIsReloadingTransition] = useState<boolean>(false);

  const activeToastIdRef = useRef<string | null>(null);
  // Release notes of the installed version ("Nouveauté" modal), shown on the first launch after the update
  const [whatsNew, setWhatsNew] = useState<WhatsNewEntry | null>(null);
  const whatsNewOpenRef = useRef(false);
  const isUpdatingRef = useRef<boolean>(false);
  isUpdatingRef.current = isUpdating;

  // Version the user dismissed by hand (kept for the whole session)
  const dismissedVersionRef = useRef<string | null>(
    typeof window !== 'undefined'
      ? (() => {
          try {
            return sessionStorage.getItem('kzzt_dismissed_update_version');
          } catch {
            return null;
          }
        })()
      : null,
  );

  // Start the download and install
  const triggerUpdate = useCallback(async () => {
    if (isUpdatingRef.current) return;
    setIsUpdating(true);
    // Show the update overlay right away for a smooth transition
    setIsReloadingTransition(true);
    setUpdateStatusText('TÉLÉCHARGEMENT DU NOUVEAU PAQUET...');

    // Loop the install soundtrack
    soundEffects.playUpdating();

    try {
      const isTauri = typeof window !== 'undefined' && Boolean((window as any).__TAURI_INTERNALS__);
      if (isTauri) {
        try {
          const { check } = await import('@tauri-apps/plugin-updater');
          const update = await check();
          if (update) {
            let downloaded = 0;
            let contentLength = 0;
            await update.downloadAndInstall((event) => {
              switch (event.event) {
                case 'Started':
                  contentLength = event.data.contentLength || 0;
                  setUpdateStatusText('TÉLÉCHARGEMENT DU PAQUET...');
                  break;
                case 'Progress':
                  downloaded += event.data.chunkLength;
                  if (contentLength > 0) {
                    const pct = Math.round((downloaded / contentLength) * 100);
                    setUpdateStatusText(`TÉLÉCHARGEMENT... ${pct}%`);
                  }
                  break;
                case 'Finished':
                  setUpdateStatusText('INSTALLATION DU PAQUET...');
                  break;
              }
            });

            setUpdateStatusText('REDÉMARRAGE DU SYSTÈME...');
            await new Promise((r) => setTimeout(r, 600));
            // Fade the sound out before restarting
            await soundEffects.stopUpdating(600);

            await relaunchDesktopApp();
            return;
          }
        } catch (tauriErr) {
          console.warn('[UpdateProvider] Mode Webview, rechargement des assets :', tauriErr);
        }
      }

      // Web / WebView: transition and full cache refresh
      await new Promise((r) => setTimeout(r, 700));
      setUpdateStatusText('APPLICATION DU PATCH & VÉRIFICATION...');
      await new Promise((r) => setTimeout(r, 700));

      setUpdateStatusText('PURGE DU CACHE & REDÉMARRAGE DU NOYAU...');

      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((k) => window.caches.delete(k)));
        } catch {}
      }

      // Give the progress bar time to animate and the music time to fade
      await soundEffects.stopUpdating(800);
      // Desktop app: full restart rather than a page reload. On Mac,
      // after a reload, Web Audio sounds (typing, ringtone previews) stay silent
      // until the app is quit.
      if (isTauri) {
        try {
          await relaunchDesktopApp();
          return;
        } catch (relaunchErr) {
          console.warn(
            '[UpdateProvider] Redémarrage impossible, rechargement de la page :',
            relaunchErr,
          );
        }
      }
      window.location.reload();
    } catch (err: any) {
      console.error('[UpdateProvider] Erreur lors de la mise à jour :', err);
      toast.error(err.message || t('updateContext.updateFailed'), t('updateContext.updateError'));
      setIsReloadingTransition(false);
      soundEffects.stopUpdating(300);
    } finally {
      setIsUpdating(false);
      setUpdateStatusText(null);
    }
  }, [toast, t]);

  // Close the toast and mark it dismissed (shows the button in the top bar)
  const dismissToast = useCallback(() => {
    setIsToastDismissed(true);
    if (updateVersion) {
      dismissedVersionRef.current = updateVersion;
      try {
        sessionStorage.setItem('kzzt_dismissed_update_version', updateVersion);
      } catch {}
    }
    if (activeToastIdRef.current) {
      removeToast(activeToastIdRef.current);
      activeToastIdRef.current = null;
    }
  }, [removeToast, updateVersion]);

  // Show the special update toast
  const presentUpdateToast = useCallback(
    (version: string) => {
      // If the user explicitly closed the toast for this version, do not show it again
      const storedDismissed = (() => {
        try {
          return sessionStorage.getItem('kzzt_dismissed_update_version');
        } catch {
          return null;
        }
      })();

      if (storedDismissed === version || dismissedVersionRef.current === version) {
        setIsToastDismissed(true);
        return;
      }

      // If the update toast is already on screen, do nothing:
      // destroying/recreating it would make it flicker / bounce
      if (activeToastIdRef.current) {
        return;
      }

      setIsToastDismissed(false);

      // Play the update notification sound ("update.mp3")
      soundEffects.playUpdate();

      const id = toast.update(
        t('updateContext.aNewKzztUpdateIs', { v1: version ? `v${version}` : 'disponible' }),
        t('updateContext.updateSystem'),
        {
          action: {
            label: t('updateContext.update'),
            onClick: () => triggerUpdate(),
            loading: isUpdating,
            loadingText: updateStatusText || 'INSTALLATION...',
          },
          onClose: () => {
            setIsToastDismissed(true);
            dismissedVersionRef.current = version;
            try {
              sessionStorage.setItem('kzzt_dismissed_update_version', version);
            } catch {}
            activeToastIdRef.current = null;
          },
        },
      );

      activeToastIdRef.current = id;
    },
    [toast, triggerUpdate, isUpdating, updateStatusText, t],
  );

  // New version available: always the toast; release notes show after the update
  const presentUpdate = useCallback(
    (version: string) => {
      const storedDismissed = (() => {
        try {
          return sessionStorage.getItem('kzzt_dismissed_update_version');
        } catch {
          return null;
        }
      })();
      if (storedDismissed === version || dismissedVersionRef.current === version) {
        setIsToastDismissed(true);
        return;
      }
      if (activeToastIdRef.current) return;
      presentUpdateToast(version);
    },
    [presentUpdateToast],
  );

  // Stable references to avoid render loops
  const presentUpdateRef = useRef(presentUpdate);
  presentUpdateRef.current = presentUpdate;

  const closeWhatsNew = useCallback(() => {
    whatsNewOpenRef.current = false;
    if (whatsNew) markWhatsNewSeen(whatsNew.id);
    setWhatsNew(null);
    rememberLaunchedVersion(CURRENT_APP_VERSION);
  }, [whatsNew]);

  // Update button in the left column
  const requestUpdate = useCallback(() => {
    void triggerUpdate();
  }, [triggerUpdate]);

  // Check whether an update is available (Tauri or backend API)
  const checkUpdate = useCallback(async (): Promise<boolean> => {
    try {
      const isTauri = typeof window !== 'undefined' && Boolean((window as any).__TAURI_INTERNALS__);
      if (isTauri) {
        try {
          const { check } = await import('@tauri-apps/plugin-updater');
          const update = await check();
          if (update) {
            setIsUpdateAvailable(true);
            setUpdateVersion(update.version);
            setUpdateNotes(update.body || null);

            const storedDismissed = (() => {
              try {
                return sessionStorage.getItem('kzzt_dismissed_update_version');
              } catch {
                return null;
              }
            })();

            if (
              storedDismissed === update.version ||
              dismissedVersionRef.current === update.version
            ) {
              setIsToastDismissed(true);
            } else {
              void presentUpdateRef.current(update.version);
            }
            return true;
          }
        } catch (tauriErr) {
          console.warn('[UpdateContext] Erreur vérification Tauri updater :', tauriErr);
        }
      }

      // Query the backend API, with an absolute URL if needed
      const res = await fetch(`${API_BASE_URL}/api/updates/check?version=${CURRENT_APP_VERSION}`);
      if (res.ok) {
        const data = await res.json();
        if (
          data.updateAvailable &&
          data.latestVersion &&
          isNewerSemver(data.latestVersion, CURRENT_APP_VERSION)
        ) {
          setIsUpdateAvailable(true);
          setUpdateVersion(data.latestVersion);
          setUpdateNotes(data.releaseNotes || null);

          // Already closed by hand for this version: do not show the toast again
          const storedDismissed = (() => {
            try {
              return sessionStorage.getItem('kzzt_dismissed_update_version');
            } catch {
              return null;
            }
          })();

          if (
            storedDismissed === data.latestVersion ||
            dismissedVersionRef.current === data.latestVersion
          ) {
            setIsToastDismissed(true);
          } else {
            void presentUpdateRef.current(data.latestVersion);
          }
          return true;
        } else {
          // The app is already on the latest version
          setIsUpdateAvailable(false);
          setUpdateVersion(null);
          setUpdateNotes(null);
          if (activeToastIdRef.current) {
            removeToast(activeToastIdRef.current);
            activeToastIdRef.current = null;
          }
        }
      }
    } catch {
      // Do not spam the console while offline
    }
    return false;
  }, [removeToast]);

  const checkUpdateRef = useRef(checkUpdate);
  checkUpdateRef.current = checkUpdate;

  // Automatic check on mount, on reconnection and on window focus (no loop)
  useEffect(() => {
    let lastChecked = 0;
    const throttledCheck = () => {
      const now = Date.now();
      if (now - lastChecked >= 15000) {
        lastChecked = now;
        checkUpdateRef.current();
      }
    };

    const timer = setTimeout(() => {
      throttledCheck();
    }, 1500);

    // Periodic check every 10 minutes
    const interval = setInterval(
      () => {
        throttledCheck();
      },
      10 * 60 * 1000,
    );

    // Check when the app regains focus (throttled to 15 s)
    const handleFocus = () => {
      throttledCheck();
    };
    window.addEventListener('focus', handleFocus);

    // Check on socket reconnection (throttled to 15 s)
    const handleSocketConnect = () => {
      throttledCheck();
    };
    socket.on('connect', handleSocketConnect);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      socket.off('connect', handleSocketConnect);
    };
  }, []);

  // Outdated desktop app (binary < MIN_SAFE_DESKTOP_VERSION): reinstall required.
  // Old binaries allow reading their version; from 0.1.39 on, this
  // permission is no longer granted to the site, so a failure means an up-to-date binary.
  useEffect(() => {
    const isTauri = typeof window !== 'undefined' && Boolean((window as any).__TAURI_INTERNALS__);
    if (!isTauri) return;
    let cancelled = false;

    (async () => {
      let desktopVersion: string;
      try {
        const { getVersion } = await import('@tauri-apps/api/app');
        desktopVersion = await getVersion();
      } catch {
        return;
      }
      if (cancelled || !isNewerSemver(MIN_SAFE_DESKTOP_VERSION, desktopVersion)) return;
      try {
        if (sessionStorage.getItem(REINSTALL_DISMISSED_KEY) === desktopVersion) return;
      } catch {}

      const installerUrl = `${API_BASE_URL || window.location.origin}/api/updates/latest/${getInstallerPlatform()}`;
      soundEffects.playUpdate();
      toast.update(
        i18n.t('updateContext.yourKzztAppVIs', { desktopVersion }),
        i18n.t('updateContext.outdatedVersionReinstallRequired'),
        {
          action: {
            label: i18n.t('updateContext.download'),
            onClick: () => openExternalUrl(installerUrl),
          },
          onClose: () => {
            try {
              sessionStorage.setItem(REINSTALL_DISMISSED_KEY, desktopVersion);
            } catch {}
          },
        },
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [toast]);

  // Realtime listening through Socket.IO: when the admin or the server pushes an update
  useEffect(() => {
    const handleRemoteUpdate = (data: { version: string; releaseNotes?: string }) => {
      setIsUpdateAvailable(true);
      setUpdateVersion(data.version);
      setUpdateNotes(data.releaseNotes || null);

      const storedDismissed = (() => {
        try {
          return sessionStorage.getItem('kzzt_dismissed_update_version');
        } catch {
          return null;
        }
      })();

      if (storedDismissed === data.version || dismissedVersionRef.current === data.version) {
        setIsToastDismissed(true);
      } else {
        void presentUpdateRef.current(data.version);
      }
    };

    socket.on('system:update_available', handleRemoteUpdate);
    return () => {
      socket.off('system:update_available', handleRemoteUpdate);
    };
  }, []);

  // First launch after an update: the most recent release notes published since the
  // last version launched on this device (skipped versions included), shown only once.
  // Device with no history (fresh install): only the notes of the installed version.
  const presentInstalled = useCallback(async (installedVersion: string) => {
    if (whatsNewOpenRef.current) return;
    const previous = lastLaunchedVersion();
    const entry = await loadWhatsNew(previous ?? '0.0.0', installedVersion);
    const fresh =
      entry && !isWhatsNewSeen(entry.id) && (previous || entry.version === installedVersion);
    if (!fresh || whatsNewOpenRef.current) {
      rememberLaunchedVersion(installedVersion);
      return;
    }
    // Version saved on close: an app quit with the modal open will show it again on next launch
    whatsNewOpenRef.current = true;
    setWhatsNew(entry);
  }, []);
  // Only once inside the app: no card on top of a new visitor's sign-in screen,
  // nor on top of accepting new terms of service
  const { user } = useAuth();
  const signedIn = Boolean(user) && user?.legalAcceptedVersion === LEGAL_VERSION;
  useEffect(() => {
    if (!signedIn) return;
    const timer = setTimeout(() => void presentInstalled(CURRENT_APP_VERSION), 2500);
    return () => clearTimeout(timer);
  }, [presentInstalled, signedIn]);

  // Expose a simulation helper to test right away from the browser console
  useEffect(() => {
    (window as any).__kzztSimulateInstalled = (version = CURRENT_APP_VERSION) =>
      void presentInstalled(version);
    (window as any).__kzztSimulateUpdate = (fakeVersion = '0.2.0') => {
      setIsUpdateAvailable(true);
      setUpdateVersion(fakeVersion);
      setUpdateNotes(i18n.t('updateContext.kzztUpdateSimulator'));
      void presentUpdateRef.current(fakeVersion);
    };
    return () => {
      delete (window as any).__kzztSimulateUpdate;
      delete (window as any).__kzztSimulateInstalled;
    };
  }, [presentInstalled]);

  return (
    <UpdateContext.Provider
      value={{
        isUpdateAvailable,
        updateVersion,
        updateNotes,
        isToastDismissed,
        isUpdating,
        updateStatusText,
        triggerUpdate,
        dismissToast,
        checkUpdate,
        requestUpdate,
      }}
    >
      {whatsNew && <WhatsNewModal entry={whatsNew} onClose={closeWhatsNew} />}
      {children}

      {/* Update reload animation */}
      {isReloadingTransition && (
        <div className="fixed inset-0 z-[9999] bg-[#090b10] flex flex-col items-center justify-center select-none animate-in fade-in duration-300">
          {/* Background grid */}
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#161a26_1px,transparent_1px),linear-gradient(to_bottom,#161a26_1px,transparent_1px)] bg-[size:24px_24px] opacity-25 pointer-events-none" />

          <div className="relative z-10 flex flex-col items-center max-w-sm px-6 text-center space-y-4">
            {/* Neon logo */}
            <div className="w-14 h-14 bg-[#141622] border-2 border-[#00f59b] shadow-[0_0_30px_rgba(var(--theme-color-rgb,0,245,155),0.4)] flex items-center justify-center clip-chamfer-sm">
              <Sparkles className="w-7 h-7 text-[#00f59b] animate-pulse" />
            </div>

            <div className="space-y-1">
              <h2 className="font-['Space_Grotesk'] font-bold text-base sm:text-lg uppercase tracking-wider text-white">
                {t('updateContext.updatingKzzt')}
              </h2>
              <p className="font-mono text-xs text-[#00f59b] tracking-widest uppercase">
                {t('updateContext.reloadingTheCore')}
              </p>
            </div>

            {/* Smooth progress bar */}
            <div className="w-64 h-1.5 bg-[#181c28] border border-[#2b3145] overflow-hidden relative">
              <div className="h-full bg-gradient-to-r from-[#00f59b]/60 via-[#00f59b] to-[#00f59b] shadow-[0_0_12px_#00f59b] animate-update-bar" />
            </div>

            <span className="font-mono text-[10px] text-[#6b7086] tracking-wider uppercase">
              {t('updateContext.applyingThePatch')}
            </span>
          </div>
        </div>
      )}
    </UpdateContext.Provider>
  );
}

export function useAppUpdate() {
  const context = useContext(UpdateContext);
  if (!context) {
    throw new Error("useAppUpdate doit être utilisé à l'intérieur d'un UpdateProvider");
  }
  return context;
}
