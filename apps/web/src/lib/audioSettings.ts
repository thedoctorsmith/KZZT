/**
 * Voice settings and processing for KZZT.
 *
 * 1. Browser processing (WebRTC), fixed: echo cancellation and automatic gain always on;
 *    the browser's noise suppression only when BRUIT ZÉRO is off or failed to start
 *    (two noise reductions in a row make the voice choppy).
 * 2. BRUIT ZÉRO: AI noise reduction (RNNoise, run locally in the
 *    browser, nothing is sent anywhere), plus a soft noise gate, a
 *    high-pass filter and a light clarity EQ.
 * 3. Microphone volume.
 *
 * The same chain (createVoiceChain) is used for the mic test and for calls: what you hear in the test
 * is what the others hear.
 */
import { RnnoiseWorkletNode, loadRnnoise } from '@sapphi-red/web-noise-suppressor';
import rnnoiseWorkletUrl from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import rnnoiseWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import { DEFAULT_RINGTONE, type RingtoneId } from './ringtones';
import i18n from '../i18n';

export interface VoiceProcessingSettings {
  /** BRUIT ZÉRO: AI noise reduction (keyboard, fan, background noise) */
  bruitZeroEnabled: boolean;
  /** Strength of the BRUIT ZÉRO noise gate (10 to 100 %) */
  noiseReductionIntensity: number;

  // Devices and levels
  selectedInputId: string;
  selectedOutputId: string;
  inputVolume: number;
  outputVolume: number;

  /** Mic always open ('voice') or only while a key is held ('ptt') */
  inputMode: 'voice' | 'ptt';
  pttKey: PttKey;
  /** Delay before muting the mic after release (ms): lets the end of the sentence through */
  pttReleaseDelay: number;

  /** Ringtone for incoming private calls and its volume (0 to 100 %) */
  ringtone: RingtoneId;
  ringtoneVolume: number;
}

/** Push-to-talk key: KeyboardEvent.code + modifiers */
export interface PttKey {
  code: string;
  alt?: boolean;
  ctrl?: boolean;
  shift?: boolean;
  meta?: boolean;
}

export const DEFAULT_VOICE_SETTINGS: VoiceProcessingSettings = {
  bruitZeroEnabled: true,
  noiseReductionIntensity: 60,
  selectedInputId: 'default',
  selectedOutputId: 'default',
  inputVolume: 85,
  outputVolume: 100,
  inputMode: 'voice',
  pttKey: { code: 'Space', alt: true },
  pttReleaseDelay: 200,
  ringtone: DEFAULT_RINGTONE,
  ringtoneVolume: 100,
};

const STORAGE_KEY = 'kzzt_voice_settings_v2';

/** Old removed settings: ignored when reading (browser processing is now fixed). */
const RETIRED_KEYS = ['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const;

/** Stored settings, migrating the old single "voiceCleanEnabled" switch. */
export function getVoiceSettings(): VoiceProcessingSettings {
  if (typeof window === 'undefined') return DEFAULT_VOICE_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    const stored = JSON.parse(raw) as Record<string, unknown>;
    const legacy =
      typeof stored.voiceCleanEnabled === 'boolean' ? stored.voiceCleanEnabled : undefined;
    delete stored.voiceCleanEnabled;
    for (const key of RETIRED_KEYS) delete stored[key];
    return {
      ...DEFAULT_VOICE_SETTINGS,
      ...(legacy !== undefined ? { bruitZeroEnabled: legacy } : {}),
      ...(stored as Partial<VoiceProcessingSettings>),
    };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

/** Saves and broadcasts the new voice settings. */
export function saveVoiceSettings(
  updates: Partial<VoiceProcessingSettings>,
): VoiceProcessingSettings {
  if (typeof window === 'undefined') return DEFAULT_VOICE_SETTINGS;
  try {
    const updated = { ...getVoiceSettings(), ...updates };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('kzzt:voice_settings_changed', { detail: updated }));
    return updated;
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

/**
 * Browser processing to apply to the mic track. The browser's noise suppression is
 * only used without BRUIT ZÉRO: `bruitZeroRunning` is false if the AI failed to start.
 */
export function browserProcessingConstraints(
  settings: VoiceProcessingSettings,
  bruitZeroRunning = settings.bruitZeroEnabled,
): MediaTrackConstraints {
  return {
    echoCancellation: true,
    noiseSuppression: !bruitZeroRunning,
    autoGainControl: true,
  };
}

/** getUserMedia constraints (chosen mic, browser processing). */
export function buildAudioConstraints(
  customSettings?: Partial<VoiceProcessingSettings>,
): MediaStreamConstraints {
  const settings = { ...getVoiceSettings(), ...customSettings };
  const audioConstraints: MediaTrackConstraints = browserProcessingConstraints(settings);
  // "ideal" rather than "exact": never an OverconstrainedError if the mic is gone
  if (settings.selectedInputId && settings.selectedInputId !== 'default') {
    audioConstraints.deviceId = { ideal: settings.selectedInputId };
  }
  // Loose constraints that accept any hardware sample rate (AirPods 16/24 kHz, Mac 44.1/48 kHz)
  audioConstraints.channelCount = { ideal: 1 };
  audioConstraints.sampleRate = { ideal: 48000 };
  return { audio: audioConstraints, video: false };
}

/**
 * Resilient mic stream: full settings, then the default mic, then raw audio.
 */
export async function getSafeAudioStream(
  customSettings?: Partial<VoiceProcessingSettings>,
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new DOMException(i18n.t('audioSettings.microphoneNotSupported'), 'NotSupportedError');
  }
  const currentSettings = { ...getVoiceSettings(), ...customSettings };
  try {
    return await navigator.mediaDevices.getUserMedia(buildAudioConstraints(currentSettings));
  } catch (err) {
    if ((err as DOMException)?.name === 'NotAllowedError') throw err; // denied: do not ask three times
    console.warn('Échec contraintes personnalisées, tentative avec micro par défaut :', err);
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: browserProcessingConstraints(currentSettings),
        video: false,
      });
    } catch (fallbackErr) {
      console.warn('Échec contraintes standard, tentative audio brut :', fallbackErr);
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
  }
}

/** Explains why the mic will not open, and where to allow it. */
export function micErrorMessage(err: unknown): string {
  const name = (err as DOMException | undefined)?.name;
  if (name === 'NotAllowedError') {
    const isMacApp = '__TAURI_INTERNALS__' in window && /Mac/.test(navigator.userAgent);
    return isMacApp
      ? i18n.t('audioSettings.microphoneDeniedAllowKzztIn')
      : i18n.t('audioSettings.microphoneDeniedAllowItFor');
  }
  if (name === 'NotFoundError') return i18n.t('audioSettings.noMicrophoneFoundPlugOne');
  if (name === 'NotSupportedError') return i18n.t('audioSettings.theMicrophoneIsNotAvailable');
  return i18n.t('audioSettings.couldNotOpenTheMicrophone');
}

// --- BRUIT ZÉRO (RNNoise) --------------------------------------------------------------------------

let rnnoiseBinary: Promise<ArrayBuffer> | null = null;
const workletReady = new WeakMap<BaseAudioContext, Promise<void>>();

/** Loads RNNoise into an audio context (binary downloaded only once). */
async function prepareRnnoise(ctx: AudioContext): Promise<ArrayBuffer> {
  if (!rnnoiseBinary) {
    rnnoiseBinary = loadRnnoise({ url: rnnoiseWasmUrl, simdUrl: rnnoiseSimdWasmUrl }).catch(
      (err) => {
        rnnoiseBinary = null;
        throw err;
      },
    );
  }
  let ready = workletReady.get(ctx);
  if (!ready) {
    ready = ctx.audioWorklet.addModule(rnnoiseWorkletUrl);
    workletReady.set(ctx, ready);
  }
  const [binary] = await Promise.all([rnnoiseBinary, ready]);
  return binary;
}

/** Screen sharing is possible on this device (missing on iPhone and most phones). */
export function canShareScreen(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function'
  );
}

// --- Audio context prepared during a gesture (iOS Safari) ---------------------------------------
// iOS Safari blocks any audio context created outside a gesture. The voice chain is created after
// the mic permission (so outside the gesture): its context is prepared at the moment of the tap
// (join, call, answer) and the chain picks it up.
let primedCtx: AudioContext | null = null;
let primedTimer: ReturnType<typeof setTimeout> | null = null;

/** Call during a user gesture, right before opening the mic. */
export function primeVoiceAudio() {
  if (typeof window === 'undefined') return;
  try {
    if (!primedCtx || primedCtx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      primedCtx = new AudioCtx({ sampleRate: 48000, latencyHint: 'interactive' });
    }
    primedCtx.resume().catch(() => {});
    // Not used (call declined, unanswered): closed after the maximum ringing time
    if (primedTimer) clearTimeout(primedTimer);
    primedTimer = setTimeout(() => {
      primedCtx?.close().catch(() => {});
      primedCtx = null;
    }, 45_000);
  } catch {}
}

function takePrimedContext(): AudioContext | null {
  const ctx = primedCtx;
  primedCtx = null;
  if (primedTimer) clearTimeout(primedTimer);
  primedTimer = null;
  return ctx && ctx.state !== 'closed' ? ctx : null;
}

export interface VoiceChain {
  /** Processed stream, to send to the others (or to listen to in the mic test) */
  processedStream: MediaStream;
  audioContext: AudioContext;
  /** BRUIT ZÉRO actually running (false if the AI failed to start on this device) */
  isBruitZeroActive: () => boolean;
  updateSettings: (newSettings: VoiceProcessingSettings) => Promise<void>;
  /** Swaps the mic (device change) without touching the outgoing stream */
  replaceInput: (newRawStream: MediaStream) => void;
  cleanup: () => void;
}

/**
 * Mic processing chain:
 * mic → [RNNoise] → 75 Hz high-pass → 3.2 kHz clarity → noise gate → volume → outgoing stream.
 * The audio context runs at 48 kHz (the rate RNNoise expects).
 */
export async function createVoiceChain(
  rawStream: MediaStream,
  initialSettings: VoiceProcessingSettings,
): Promise<VoiceChain> {
  let settings = { ...initialSettings };
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const ctx: AudioContext =
    takePrimedContext() ?? new AudioCtx({ sampleRate: 48000, latencyHint: 'interactive' });

  let rawInput = rawStream;
  let source = ctx.createMediaStreamSource(rawInput);
  const destination = ctx.createMediaStreamDestination();

  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'highpass';
  rumbleFilter.Q.value = 0.707;

  const clarityFilter = ctx.createBiquadFilter();
  clarityFilter.type = 'peaking';
  clarityFilter.frequency.value = 3200;
  clarityFilter.Q.value = 1.0;

  const gateGain = ctx.createGain();
  gateGain.gain.value = 1.0;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.2;

  const volumeGain = ctx.createGain();

  rumbleFilter.connect(clarityFilter);
  clarityFilter.connect(gateGain);
  gateGain.connect(volumeGain);
  volumeGain.connect(destination);
  // The gate listens to the signal after noise reduction (otherwise the noise would keep it open)
  clarityFilter.connect(analyser);

  let rnnoise: RnnoiseWorkletNode | null = null;
  let rnnoiseFailed = false;

  const ensureRnnoise = async () => {
    if (rnnoise || rnnoiseFailed) return;
    try {
      const wasmBinary = await prepareRnnoise(ctx);
      rnnoise = new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary });
    } catch (err) {
      rnnoiseFailed = true;
      console.warn('BRUIT ZÉRO indisponible sur cet appareil :', err);
    }
  };

  /** (Re)connects the mic, through RNNoise when BRUIT ZÉRO is on. */
  const wireInput = () => {
    try {
      source.disconnect();
    } catch (_) {}
    try {
      rnnoise?.disconnect();
    } catch (_) {}
    if (settings.bruitZeroEnabled && rnnoise) {
      source.connect(rnnoise);
      rnnoise.connect(rumbleFilter);
    } else {
      source.connect(rumbleFilter);
    }
  };

  const applyLevels = () => {
    const t = ctx.currentTime;
    const on = settings.bruitZeroEnabled;
    const intensity = Math.max(0.1, settings.noiseReductionIntensity / 100);
    volumeGain.gain.setTargetAtTime(Math.max(0.05, settings.inputVolume / 100), t, 0.02);
    rumbleFilter.frequency.setTargetAtTime(on ? 65 + intensity * 25 : 10, t, 0.02);
    clarityFilter.gain.setTargetAtTime(on ? 1.0 + intensity : 0, t, 0.02);
    if (!on) gateGain.gain.setTargetAtTime(1.0, t, 0.02);
  };

  if (settings.bruitZeroEnabled) await ensureRnnoise();
  wireInput();
  applyLevels();

  // Soft noise gate: opens in 15 ms, holds 250 ms (ends of sentences), closes in 120 ms
  const timeData = new Float32Array(analyser.fftSize);
  let lastSpeechTime = ctx.currentTime;
  let isGateOpen = true;
  const gateTimer = setInterval(() => {
    if (!settings.bruitZeroEnabled || ctx.state !== 'running') return;
    analyser.getFloatTimeDomainData(timeData);
    let sumSquares = 0;
    for (let i = 0; i < timeData.length; i++) {
      const v = timeData[i] || 0;
      sumSquares += v * v;
    }
    const rms = Math.sqrt(sumSquares / timeData.length);
    const intensity = Math.max(0.1, settings.noiseReductionIntensity / 100);
    const threshold = 0.003 + 0.012 * intensity;
    const now = ctx.currentTime;
    if (rms > threshold) {
      lastSpeechTime = now;
      if (!isGateOpen) {
        isGateOpen = true;
        gateGain.gain.setTargetAtTime(1.0, now, 0.015);
      }
    } else if (isGateOpen && now - lastSpeechTime > 0.25) {
      isGateOpen = false;
      gateGain.gain.setTargetAtTime(Math.max(0.04, 1.0 - intensity * 0.94), now, 0.12);
    }
  }, 20); // setInterval rather than requestAnimationFrame: keeps running when the window is hidden

  const applyBrowserProcessing = () => {
    const constraints = browserProcessingConstraints(
      settings,
      settings.bruitZeroEnabled && !!rnnoise,
    );
    rawInput.getAudioTracks().forEach((track) => {
      track.applyConstraints(constraints).catch(() => {});
    });
  };
  // BRUIT ZÉRO failed to start: the browser's noise suppression takes over
  if (settings.bruitZeroEnabled && !rnnoise) applyBrowserProcessing();

  return {
    processedStream: destination.stream,
    audioContext: ctx,
    isBruitZeroActive: () => settings.bruitZeroEnabled && !!rnnoise,
    updateSettings: async (newSettings) => {
      const bruitZeroChanged = newSettings.bruitZeroEnabled !== settings.bruitZeroEnabled;
      settings = { ...newSettings };
      if (settings.bruitZeroEnabled) await ensureRnnoise();
      if (bruitZeroChanged) wireInput();
      applyLevels();
      applyBrowserProcessing();
    },
    replaceInput: (newRawStream) => {
      try {
        source.disconnect();
      } catch (_) {}
      rawInput = newRawStream;
      source = ctx.createMediaStreamSource(rawInput);
      wireInput();
      if (settings.bruitZeroEnabled && !rnnoise) applyBrowserProcessing();
    },
    cleanup: () => {
      clearInterval(gateTimer);
      try {
        source.disconnect();
      } catch (_) {}
      try {
        rnnoise?.disconnect();
        rnnoise?.destroy();
      } catch (_) {}
      ctx.close().catch(() => {});
    },
  };
}
