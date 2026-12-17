/**
 * Speech detection (green border): my voice and everyone else's.
 *
 * A single audio context shared by every measurement:
 * - iOS Safari creates a "suspended" context outside a user gesture and refuses to resume it
 *   without a touch: it is resumed on every gesture (touch, click, key) and when coming back to the app.
 * - iOS Safari limits the number of open contexts: one per participant ended up failing.
 * - Desktop app: after sleep or an AirPods switch, the context may stop measuring anything
 *   (border off for good): it is then replaced and every measurement reconnects to it.
 */

import { onAudioDisruption } from './audioDisruption';

const SPEAKING_THRESHOLD = 14; // spectrum average (0–255) above which someone is speaking

let sharedCtx: AudioContext | null = null;
let unlockInstalled = false;
let watchers = 0;

function resumeShared() {
  if (sharedCtx && sharedCtx.state !== 'running' && sharedCtx.state !== 'closed') {
    sharedCtx.resume().catch(() => {});
  }
}

function installUnlock() {
  if (unlockInstalled || typeof window === 'undefined') return;
  unlockInstalled = true;
  // touchend and click: the only gestures iOS Safari always accepts to start audio
  for (const type of ['pointerdown', 'touchend', 'click', 'keydown']) {
    window.addEventListener(type, resumeShared, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) resumeShared();
  });
  onAudioDisruption(() => {
    const old = sharedCtx;
    sharedCtx = null;
    old?.close().catch(() => {});
    if (watchers > 0) getSharedContext();
  });
}

function getSharedContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    sharedCtx = new Ctx();
  }
  installUnlock();
  resumeShared();
  return sharedCtx;
}

/** Call during a gesture (join, call, answer): the context starts right away. */
export function primeSpeakingDetection() {
  getSharedContext();
}

/**
 * Watches a stream's level and reports "speaking / stopped speaking" changes.
 * `getStream` is read again on every measurement: a stream that arrives later (mic permission)
 * or is replaced (mic change, BRUIT ZÉRO) is followed automatically.
 */
export function watchSpeaking(
  getStream: () => MediaStream | null | undefined,
  onChange: (speaking: boolean) => void,
): () => void {
  const initialCtx = getSharedContext();
  if (!initialCtx) return () => {};
  let ctx: AudioContext = initialCtx;
  watchers++;

  let analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  const data = new Uint8Array(analyser.frequencyBinCount);
  let source: MediaStreamAudioSourceNode | null = null;
  let currentTrackId: string | null = null;
  let speaking = false;
  let cancelled = false;
  let frame = 0;
  let lastResume = 0;

  const setSpeaking = (next: boolean) => {
    if (next === speaking) return;
    speaking = next;
    onChange(next);
  };

  const attach = () => {
    const stream = getStream();
    const track = stream?.getAudioTracks()[0] ?? null;
    const trackId = track && track.readyState === 'live' ? track.id : null;
    if (trackId === currentTrackId) return;
    source?.disconnect();
    source = null;
    currentTrackId = trackId;
    if (!stream || !trackId) return;
    try {
      source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
    } catch (e) {
      console.warn('Détection de la parole indisponible :', e);
    }
  };

  const tick = () => {
    if (cancelled) return;
    // Context replaced (sleep, AirPods): new measurement on the new one
    if (sharedCtx && sharedCtx !== ctx) {
      source?.disconnect();
      source = null;
      currentTrackId = null;
      analyser.disconnect();
      ctx = sharedCtx;
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
    }
    attach();
    // Paused by the system ("interrupted"): resume without waiting for a click, once per second
    if (ctx.state !== 'running' && performance.now() - lastResume > 1000) {
      lastResume = performance.now();
      resumeShared();
    }
    if (source && ctx.state === 'running') {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] ?? 0;
      setSpeaking(sum / data.length > SPEAKING_THRESHOLD);
    } else {
      setSpeaking(false);
    }
    frame = requestAnimationFrame(tick);
  };
  tick();

  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
    source?.disconnect();
    analyser.disconnect();
    if (speaking) onChange(false);
    // Nothing left to measure (call ended): the context goes to sleep (battery)
    // (delay: muting then unmuting the mic restarts a measurement right away)
    if (--watchers === 0) {
      const idle = ctx;
      setTimeout(() => {
        if (watchers === 0 && idle.state === 'running') idle.suspend().catch(() => {});
      }, 3000);
    }
  };
}
