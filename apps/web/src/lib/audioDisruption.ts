/**
 * Computer sleep or audio device change (AirPods connected, switching to mic mode):
 * in the desktop app (WebKit), open audio contexts and mics can then claim to be
 * "running" while producing nothing. Audio modules subscribe here to rebuild themselves.
 */

export type AudioDisruption = 'sleep' | 'devicechange';
type Listener = (reason: AudioDisruption) => void;

const listeners = new Set<Listener>();
let installed = false;

function emit(reason: AudioDisruption) {
  listeners.forEach((fn) => {
    try {
      fn(reason);
    } catch (e) {
      console.warn('[audioDisruption]', e);
    }
  });
}

function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  navigator.mediaDevices?.addEventListener?.('devicechange', () => emit('devicechange'));
  // A 5 s timer that wakes up very late: the computer was asleep
  // (or the window spent a long time in the background)
  let lastTick = Date.now();
  window.setInterval(() => {
    const now = Date.now();
    if (now - lastTick > 30_000) emit('sleep');
    lastTick = now;
  }, 5_000);
}

/** Subscribes to audio disruptions; returns the unsubscribe function. */
export function onAudioDisruption(fn: Listener): () => void {
  install();
  listeners.add(fn);
  return () => listeners.delete(fn);
}
