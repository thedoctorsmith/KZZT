/**
 * Mac desktop app: keeps WebKit's audio engine at normal priority.
 *
 * Window hidden and no sound playing: WebKit moves the page and its audio ("GPU") process to
 * low priority. The audio process then loops on "HALC_ProxyIOContext::IOWorkLoop: skipping cycle
 * due to overload" and never recovers, even once the window is back: voice, ringtones and keyboard silent
 * until the app is relaunched (seen in the macOS logs, November 2026). WebKit keeps the priority
 * as long as the page "plays sound": so it continuously plays a tiny constant value
 * (1e-4, no frequency: inaudible), which counts as sound since the sample is not zero.
 */

import { onAudioDisruption } from './audioDisruption';

const INAUDIBLE_LEVEL = 0.0001;
const WATCH_INTERVAL_MS = 4_000;

let ctx: AudioContext | null = null;
// Gesture received since the context was created: without a gesture, "suspended" can be normal
let gestureSinceStart = false;
let lastProbe: { audio: number; state: string } | null = null;
let recreatedOnce = false;
let declaredDead = false;
const deadListeners = new Set<() => void>();

function start() {
  gestureSinceStart = false;
  lastProbe = null;
  try {
    ctx = new AudioContext();
    const source = ctx.createConstantSource();
    source.offset.value = INAUDIBLE_LEVEL;
    source.connect(ctx.destination);
    source.start();
  } catch (e) {
    console.warn('[audioKeepAlive]', e);
    ctx = null;
  }
}

function resume(e?: Event) {
  if (e) gestureSinceStart = true;
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
}

export function startDesktopAudioKeepAlive() {
  if (typeof window === 'undefined' || ctx) return;
  const isTauri = Boolean((window as any).__TAURI_INTERNALS__);
  if (!isTauri || !/Mac/i.test(navigator.platform)) return;
  start();
  // Start refused without a gesture, or paused by the system: resume on the next gesture or return
  for (const type of ['pointerdown', 'keydown'])
    window.addEventListener(type, resume, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => resume());
  // Sleep or output change (AirPods): fresh context, the old one may no longer produce anything
  onAudioDisruption(() => {
    const old = ctx;
    old?.close().catch(() => {});
    start();
  });
  window.setInterval(watch, WATCH_INTERVAL_MS);
}

/**
 * Sound output dead anyway: WebKit's audio process lost its link with macOS
 * ("Failed to acquire the AudioHAL RBSAssertion", "_StartIO(): Start failed", 2026-11-20) and
 * no fresh context plays anything any more. Only relaunching the app creates a new audio process.
 * Sign on the page side: the context clock is frozen while it claims to be "running", or resuming is impossible
 * after a gesture. The context is recreated once first; if it stays stuck, audio is dead.
 */
function watch() {
  if (!ctx || declaredDead || document.visibilityState !== 'visible') {
    lastProbe = null;
    return;
  }
  const probe = { audio: ctx.currentTime, state: ctx.state as string };
  const previous = lastProbe;
  lastProbe = probe;
  if (!previous) return;
  if (!isStalled(previous, probe, gestureSinceStart)) {
    if (probe.state === 'running') recreatedOnce = false;
    return;
  }
  if (!recreatedOnce) {
    recreatedOnce = true;
    ctx.close().catch(() => {});
    start();
    return;
  }
  declaredDead = true;
  deadListeners.forEach((fn) => fn());
}

/** Two successive readings (≈ 4 s apart) show a context that no longer produces anything. */
export function isStalled(
  previous: { audio: number; state: string },
  current: { audio: number; state: string },
  hadGesture: boolean,
): boolean {
  if (current.state === 'running')
    return previous.state === 'running' && current.audio === previous.audio;
  return hadGesture && current.state !== 'closed' && previous.state === current.state;
}

/** Mac app: warns when the sound output is dead and the app must be relaunched. */
export function onDesktopAudioDead(fn: () => void): () => void {
  deadListeners.add(fn);
  return () => deadListeners.delete(fn);
}
