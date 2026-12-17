import { useEffect } from 'react';
import { RotateCw } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { onDesktopAudioDead } from '../lib/desktopAudioKeepAlive';
import { relaunchDesktopApp } from '../lib/desktopRelaunch';
import i18n from '../i18n';

/** Mac app: sound blocked by macOS → notification with a button that relaunches the app. */
export function useDesktopAudioWatchdog() {
  const { toast } = useToast();
  useEffect(
    () =>
      onDesktopAudioDead(() => {
        toast.update(
          i18n.t('useDesktopAudioWatchdog.theAppsSoundStoppedResponding'),
          i18n.t('useDesktopAudioWatchdog.audioFrozen'),
          {
            icon: RotateCw,
            action: {
              label: i18n.t('useDesktopAudioWatchdog.restartKzzt'),
              loadingText: 'RELANCE...',
              onClick: async () => {
                await relaunchDesktopApp();
              },
            },
          },
        );
      }),
    [toast],
  );
}
