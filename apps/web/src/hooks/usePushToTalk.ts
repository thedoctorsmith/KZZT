import { useEffect, useRef } from 'react';
import type { PttKey } from '../lib/audioSettings';
import {
  PTT_RECORDING_EVENT,
  PTT_TALKING_EVENT,
  isDesktopApp,
  matchesPttKey,
  pttAccelerator,
  releasesPttKey,
} from '../lib/pushToTalk';

/**
 * Push-to-talk: `onChange(true)` on press, `onChange(false)` after release (+ delay).
 * Desktop app: global shortcut (works when KZZT is not in the foreground). Browser, or a desktop
 * app too old to have the plugin: only while the window is focused.
 */
export function usePushToTalk(
  enabled: boolean,
  key: PttKey,
  releaseDelay: number,
  onChange: (talking: boolean) => void,
) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // Read on release: changing the delay does not re-register the global shortcut
  const releaseDelayRef = useRef(releaseDelay);
  releaseDelayRef.current = releaseDelay;
  const keyId = JSON.stringify(key);

  useEffect(() => {
    if (!enabled) return;
    let held = false;
    let releaseTimer: ReturnType<typeof setTimeout> | undefined;
    let recording = false;
    // Global shortcut registered (desktop app)
    let globalActive = false;
    let disposed = false;
    const accelerator = pttAccelerator(key);

    const press = () => {
      if (recording) return;
      clearTimeout(releaseTimer);
      if (held) return;
      held = true;
      onChangeRef.current(true);
      window.dispatchEvent(new CustomEvent(PTT_TALKING_EVENT, { detail: true }));
    };
    const releaseNow = () => {
      clearTimeout(releaseTimer);
      if (!held) return;
      held = false;
      onChangeRef.current(false);
      window.dispatchEvent(new CustomEvent(PTT_TALKING_EVENT, { detail: false }));
    };
    const release = () => {
      if (!held) return;
      clearTimeout(releaseTimer);
      releaseTimer = setTimeout(releaseNow, releaseDelayRef.current);
    };

    // Focused window (always set up: also serves as a fallback if the global shortcut fails)
    const onKeyDown = (e: KeyboardEvent) => {
      if (recording || !matchesPttKey(e, key)) return;
      e.preventDefault();
      e.stopPropagation();
      press();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (held && releasesPttKey(e, key)) release();
    };
    // Window left with the key held: the release will never arrive here
    const onBlur = () => {
      if (!globalActive) releaseNow();
    };
    const onRecording = (e: Event) => {
      recording = (e as CustomEvent<boolean>).detail;
      if (recording) releaseNow();
      void (recording ? unregisterGlobal() : registerGlobal());
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener(PTT_RECORDING_EVENT, onRecording);

    // Desktop app global shortcut. Recent versions: the app registers a SINGLE key itself
    // (ptt_set_shortcut command); old versions: the global-shortcut plugin called directly.
    let viaCommand = false;
    let stopListening: (() => void) | null = null;
    const registerGlobal = async () => {
      if (!isDesktopApp() || globalActive) return;
      try {
        const [{ invoke }, { listen }] = await Promise.all([
          import('@tauri-apps/api/core'),
          import('@tauri-apps/api/event'),
        ]);
        await invoke('ptt_set_shortcut', { accelerator });
        stopListening = await listen<string>('kzzt-ptt', (e) =>
          e.payload === 'Pressed' ? press() : release(),
        );
        viaCommand = true;
      } catch {
        try {
          const { register } = await import('@tauri-apps/plugin-global-shortcut');
          await register(accelerator, (event) => (event.state === 'Pressed' ? press() : release()));
        } catch (err) {
          // Key refused by the system, or an app without a global shortcut
          console.warn(
            '[pushToTalk] Raccourci global indisponible, fenêtre active seulement :',
            err,
          );
          return;
        }
      }
      globalActive = true;
      if (disposed || recording) await unregisterGlobal();
    };
    const unregisterGlobal = async () => {
      if (!globalActive) return;
      globalActive = false;
      try {
        if (viaCommand) {
          stopListening?.();
          stopListening = null;
          const { invoke } = await import('@tauri-apps/api/core');
          await invoke('ptt_set_shortcut', { accelerator: null });
        } else {
          const { unregister } = await import('@tauri-apps/plugin-global-shortcut');
          await unregister(accelerator);
        }
      } catch {}
    };
    void registerGlobal();

    return () => {
      disposed = true;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener(PTT_RECORDING_EVENT, onRecording);
      void unregisterGlobal();
      releaseNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyId stands for `key`
  }, [enabled, keyId]);
}
