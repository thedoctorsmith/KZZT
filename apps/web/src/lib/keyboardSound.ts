/**
 * Keyboard typing sound feedback.
 *
 * - Web Audio API: sounds synthesized on every keystroke ("Mécanique doux", "Crème du soir",
 *   "Machine du bureau" profiles) or a sample decoded in memory ("Classique"). Minimal latency.
 * - Natural: a press sound and a release sound (on the actual key release), slight pitch and
 *   volume variations, a character of its own for each key and left-right panning, dedicated
 *   sounds for Space, Enter and Backspace, nothing during auto-repeat.
 * - A limiter prevents clipping, whatever a profile's settings.
 * - Resilience: recovers after the Mac sleeps, an audio output change, the first gesture.
 * - Settings kept in memory (no localStorage read while typing).
 * - Only triggers inside a text field.
 */

import { useSyncExternalStore } from 'react';
import type { KeyboardSoundProfile } from '@kzzt/shared';
import { KEYBOARD_AUDIO_B64 } from './keyboardSoundData';
import { API_BASE_URL, fetchWithAuth } from './api';
import { onAudioDisruption } from './audioDisruption';
import i18n from '../i18n';

/** Settings of a synthesized sound (same sliders as the console's sound studio). */
export interface KeyboardSynthParams {
  contact: number; // 0–100 %  : small click at the start of the keystroke
  brightness: number; // 1000–5000 Hz : muffled ↔ bright
  pitch: number; // 120–320 Hz : deep (thock) ↔ higher
  body: number; // 0–100 %  : resonance strength
  resonance: number; // 25–160 ms : dry ↔ long ringing
  thud: number; // 0–100 %  : dull bottom-out thud
  release: number; // 0–100 %  : sound of the key coming back up
  softness: number; // 0–100 %  : cuts the highs (anti-rattle)
  variation: number; // 0–100 %  : 0 = always the same sound
  spacePitch: number; // 50–100 % : pitch of the space bar relative to other keys
  stabilizers: boolean; // slight rub after the space bar
}

export interface KeyboardSoundOption {
  id: string;
  name: string;
  description: string;
  badge?: string;
  kind: 'synth' | 'sample';
  params?: KeyboardSynthParams;
  // Relative level, so every profile sounds equally loud (measured on the mean energy)
  level?: number;
  src?: string;
  b64?: string;
}

export const MECANIQUE_DOUX: KeyboardSynthParams = {
  contact: 55,
  brightness: 3000,
  pitch: 205,
  body: 60,
  resonance: 55,
  thud: 55,
  release: 40,
  softness: 55,
  variation: 60,
  spacePitch: 70,
  stabilizers: true,
};

export const DEFAULT_KEYBOARD_SOUND_ID = 'doux';

export const KEYBOARD_SOUND_OPTIONS: KeyboardSoundOption[] = [
  {
    id: 'doux',
    get name() {
      return i18n.t('keyboardSoundStudio.softMechanical');
    },
    get description() {
      return i18n.t('keyboardSound.deepRoundResonanceMuffledContact');
    },
    kind: 'synth',
    params: MECANIQUE_DOUX,
  },
  {
    id: 'creme',
    get name() {
      return i18n.t('keyboardSound.eveningCream');
    },
    get description() {
      return i18n.t('keyboardSound.deeperAndMoreMuffledA');
    },
    kind: 'synth',
    level: 1.2,
    params: {
      ...MECANIQUE_DOUX,
      pitch: 168,
      body: 75,
      resonance: 85,
      contact: 30,
      brightness: 2200,
      softness: 75,
      thud: 70,
    },
  },
  {
    id: 'bureau',
    get name() {
      return i18n.t('keyboardSound.officeMachine');
    },
    get description() {
      return i18n.t('keyboardSound.dryAndPresentLikeAn');
    },
    kind: 'synth',
    level: 0.6,
    params: {
      ...MECANIQUE_DOUX,
      pitch: 260,
      body: 35,
      resonance: 35,
      contact: 85,
      brightness: 4200,
      softness: 25,
      thud: 40,
      release: 60,
    },
  },
  {
    id: 'keyboard',
    get name() {
      return i18n.t('keyboardSound.classic');
    },
    get description() {
      return i18n.t('keyboardSound.kzztsOldSoundHigherAnd');
    },
    kind: 'sample',
    src: '/sounds/keyboard.mp3',
    b64: KEYBOARD_AUDIO_B64,
  },
];

// ---------- Sounds created in the sound studio (loaded from the server) ----------
const CUSTOM_PREFIX = 'custom:';
let customOptions: KeyboardSoundOption[] = [];
let allOptions: KeyboardSoundOption[] = KEYBOARD_SOUND_OPTIONS;
const optionSubscribers = new Set<() => void>();

/** Built-in sounds, then created sounds. */
export function getKeyboardSoundOptions(): KeyboardSoundOption[] {
  return allOptions;
}

export function useKeyboardSoundOptions(): KeyboardSoundOption[] {
  return useSyncExternalStore((fn) => {
    optionSubscribers.add(fn);
    return () => optionSubscribers.delete(fn);
  }, getKeyboardSoundOptions);
}

/** Replaces the list of created sounds; their volume is matched to the default sound. */
export async function setCustomKeyboardSounds(profiles: KeyboardSoundProfile[]): Promise<void> {
  const next: KeyboardSoundOption[] = profiles.map((p) => ({
    id: CUSTOM_PREFIX + p.id,
    name: p.name,
    description: i18n.t('keyboardSound.soundMadeForKzzt'),
    kind: 'synth',
    params: p.params,
    level: customOptions.find(
      (o) => o.id === CUSTOM_PREFIX + p.id && JSON.stringify(o.params) === JSON.stringify(p.params),
    )?.level,
  }));
  customOptions = next;
  allOptions = [...KEYBOARD_SOUND_OPTIONS, ...customOptions];
  optionSubscribers.forEach((fn) => fn());
  // Volume matching, once per setting (offline render, a few milliseconds)
  let changed = false;
  for (const o of next) {
    if (o.level !== undefined || !o.params) continue;
    o.level = await matchLoudness(o.params);
    changed = true;
  }
  if (changed && customOptions === next) {
    allOptions = [...KEYBOARD_SOUND_OPTIONS, ...customOptions];
    optionSubscribers.forEach((fn) => fn());
  }
}

/** Reloads created sounds from the server (sign-in, opening the settings, studio). */
export async function refreshCustomKeyboardSounds(): Promise<void> {
  try {
    const res = await fetchWithAuth(`${API_BASE_URL}/api/keyboard-sounds`);
    if (!res.ok) return;
    const list = (await res.json()) as KeyboardSoundProfile[];
    if (Array.isArray(list)) await setCustomKeyboardSounds(list);
  } catch {}
}

export interface KeyboardSoundSettings {
  enabled: boolean;
  volume: number; // 0 to 100
  soundId: string;
}

const STORAGE_KEY_ENABLED = 'kzzt_keyboard_sound_enabled';
const STORAGE_KEY_VOLUME = 'kzzt_keyboard_sound_volume';
const STORAGE_KEY_SOUND_ID = 'kzzt_keyboard_sound_id';
// Before November 2026, "keyboard" was the only sound: it was not a real choice. Once only,
// these settings move to the new default sound; after that, "Classique" stays a valid choice.
const STORAGE_KEY_MIGRATED = 'kzzt_keyboard_sound_v2';

export function getKeyboardSoundSettings(): KeyboardSoundSettings {
  const fallback = { enabled: false, volume: 60, soundId: DEFAULT_KEYBOARD_SOUND_ID };
  if (typeof window === 'undefined') return fallback;

  try {
    const rawEnabled = localStorage.getItem(STORAGE_KEY_ENABLED);
    const rawVolume = localStorage.getItem(STORAGE_KEY_VOLUME);
    let rawSoundId = localStorage.getItem(STORAGE_KEY_SOUND_ID);

    if (localStorage.getItem(STORAGE_KEY_MIGRATED) !== '1') {
      if (rawSoundId === 'keyboard') {
        rawSoundId = DEFAULT_KEYBOARD_SOUND_ID;
        localStorage.setItem(STORAGE_KEY_SOUND_ID, rawSoundId);
      }
      localStorage.setItem(STORAGE_KEY_MIGRATED, '1');
    }
    // A created sound is only known once the list has loaded: keep the choice until then
    const known =
      Boolean(rawSoundId?.startsWith(CUSTOM_PREFIX)) ||
      KEYBOARD_SOUND_OPTIONS.some((o) => o.id === rawSoundId);

    return {
      enabled: rawEnabled !== null ? rawEnabled === 'true' : false,
      volume: rawVolume !== null ? Math.max(0, Math.min(100, parseInt(rawVolume, 10) || 60)) : 60,
      soundId: rawSoundId && known ? rawSoundId : DEFAULT_KEYBOARD_SOUND_ID,
    };
  } catch {
    return fallback;
  }
}

export function saveKeyboardSoundSettings(
  partial: Partial<KeyboardSoundSettings>,
): KeyboardSoundSettings {
  const current = getKeyboardSoundSettings();
  const next: KeyboardSoundSettings = { ...current, ...partial };

  if (typeof window !== 'undefined') {
    try {
      if (partial.enabled !== undefined)
        localStorage.setItem(STORAGE_KEY_ENABLED, String(next.enabled));
      if (partial.volume !== undefined)
        localStorage.setItem(STORAGE_KEY_VOLUME, String(next.volume));
      if (partial.soundId !== undefined)
        localStorage.setItem(STORAGE_KEY_SOUND_ID, String(next.soundId));
      window.dispatchEvent(
        new CustomEvent('kzzt:keyboard_sound_settings_changed', { detail: next }),
      );
    } catch (e) {
      console.warn('[KeyboardSound] Impossible de sauvegarder les préférences :', e);
    }
  }

  return next;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = window.atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
  return bytes.buffer;
}

export type KeyPhase = 'down' | 'up';

// Approximate QWERTY/AZERTY layout: key column → left-right panning
const KEY_ROWS = [
  '`1234567890-=',
  'qwertyuiop[]\\',
  "asdfghjkl;'",
  'zxcvbnm,./',
  'azertyuiop',
  'qsdfghjklm',
  'wxcvbn',
];

function keyTraits(key: string) {
  const k = (key || 'k').toLowerCase();
  let col = 6;
  for (const row of KEY_ROWS) {
    const i = row.indexOf(k);
    if (i >= 0) {
      col = i;
      break;
    }
  }
  let h = 2166136261;
  for (const ch of k) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return {
    unit: ((h >>> 0) % 1000) / 1000, // fixed per key: its "character"
    pan: Math.max(-0.3, Math.min(0.3, (col - 6) / 20)),
    shape:
      key === ' '
        ? 'space'
        : key === 'Enter'
          ? 'enter'
          : key === 'Backspace' || key === 'Delete'
            ? 'back'
            : 'key',
  } as const;
}

// -------------------------------------------------------------------
// Web Audio player (synthesis + sample, limiter, automatic recovery)
// -------------------------------------------------------------------
class WebAudioSoundPlayer {
  private ctx: AudioContext | null = null;
  private output: AudioNode | null = null; // limiteur → sortie
  private noise: AudioBuffer | null = null;
  private rawSamples: Map<string, ArrayBuffer> = new Map();
  private samples: Map<string, { press: AudioBuffer; release: AudioBuffer | null }> = new Map();
  private decoding: Set<string> = new Set();
  // Audio clock watchdog: after a long Mac sleep, the context can claim to be
  // "running" while its output is dead (frozen clock); resume() cannot fix that.
  private clockProbe: { audio: number; wall: number } | null = null;
  private suspendedSince: number | null = null;

  /** Drops the current context so a fresh one is created on the next call. */
  private dropContext() {
    const old = this.ctx;
    this.ctx = null;
    this.output = null;
    this.clockProbe = null;
    this.suspendedSince = null;
    old?.close().catch(() => {});
  }

  /** True if the context is stuck (frozen clock or a resume that never completes). */
  private isStalled(ctx: AudioContext): boolean {
    const now = performance.now();
    const state = ctx.state as string;
    if (state === 'running') {
      this.suspendedSince = null;
      const probe = this.clockProbe;
      if (probe && now - probe.wall > 300 && ctx.currentTime === probe.audio) return true;
      if (!probe || now - probe.wall > 300) this.clockProbe = { audio: ctx.currentTime, wall: now };
      return false;
    }
    this.clockProbe = null;
    if (state === 'suspended' || state === 'interrupted') {
      if (this.suspendedSince === null) this.suspendedSince = now;
      return now - this.suspendedSince > 1500;
    }
    return false;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (this.ctx && this.ctx.state !== 'closed' && this.isStalled(this.ctx)) {
        console.debug('[KeyboardSound] Contexte audio bloqué : recréation');
        this.dropContext();
      }
      if (!this.ctx || this.ctx.state === 'closed') {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextClass) return null;
        const ctx: AudioContext = new AudioContextClass({ latencyHint: 'interactive' });
        // Limiter: no profile can clip, even with extreme settings
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 4;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.001;
        limiter.release.value = 0.08;
        limiter.connect(ctx.destination);
        const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        this.ctx = ctx;
        this.output = limiter;
        this.noise = noise;
        this.samples.clear();
        this.decoding.clear();
        this.reDecodeAll();
      }
      if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
        this.ctx.resume().catch(() => {});
      }
    } catch (e) {
      console.debug('[KeyboardSound] Erreur ensureContext :', e);
    }
    return this.ctx;
  }

  // Context to replace on the next gesture (sleep detected, audio output changed):
  // after a sleep, it can claim to be "running", clock included, while outputting nothing.
  private stale = false;

  markStale() {
    this.stale = true;
  }

  /** Called during a gesture (keystroke, click): the only moment a fresh context is sure to start. */
  unlock() {
    if (this.stale) {
      this.stale = false;
      if (this.ctx) {
        console.debug('[KeyboardSound] Réveil ou nouvelle sortie audio : contexte neuf');
        this.dropContext();
      }
    }
    this.ensureContext();
  }

  recover() {
    // Doomed context: it will be recreated on the next keystroke
    if (this.stale) return;
    this.ensureContext();
    this.reDecodeAll();
    // Shortly after, check that the clock really moves; otherwise the context is recreated
    const ctx = this.ctx;
    if (!ctx) return;
    const audio = ctx.currentTime;
    setTimeout(() => {
      if (this.ctx !== ctx || ctx.state === 'closed') return;
      if (ctx.state === 'running' && ctx.currentTime === audio) {
        console.debug('[KeyboardSound] Horloge audio figée au réveil : recréation');
        this.dropContext();
        this.ensureContext();
      }
    }, 400);
  }

  get available() {
    return Boolean(this.ensureContext());
  }

  // ---------- Sample ("Classique") ----------
  preloadSample(soundId: string, b64Data?: string, url?: string) {
    if (typeof window === 'undefined' || this.rawSamples.has(soundId)) return;
    if (b64Data) {
      try {
        this.rawSamples.set(soundId, base64ToArrayBuffer(b64Data));
        this.reDecodeAll();
        return;
      } catch {}
    }
    if (url) {
      fetch(url)
        .then((res) => res.arrayBuffer())
        .then((ab) => {
          this.rawSamples.set(soundId, ab);
          this.reDecodeAll();
        })
        .catch(() => {});
    }
  }

  private reDecodeAll() {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return;
    this.rawSamples.forEach((buffer, soundId) => {
      if (this.samples.has(soundId) || this.decoding.has(soundId)) return;
      this.decoding.add(soundId);
      const done = (decoded: AudioBuffer) => {
        this.decoding.delete(soundId);
        if (this.ctx === ctx) this.samples.set(soundId, splitSample(ctx, decoded));
      };
      const fail = () => this.decoding.delete(soundId);
      try {
        // decodeAudioData detaches the buffer it receives: always pass a copy
        const p = ctx.decodeAudioData(buffer.slice(0), done, fail);
        if (p && typeof p.then === 'function') p.then(done).catch(fail);
      } catch {
        fail();
      }
    });
  }

  playSample(soundId: string, volume: number, phase: KeyPhase, key: string): boolean {
    const ctx = this.ensureContext();
    const sample = this.samples.get(soundId);
    if (!ctx || !this.output || !sample) return false;
    const buffer = phase === 'up' ? sample.release : sample.press;
    if (!buffer) return true;
    try {
      const traits = keyTraits(key);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value =
        (0.97 + traits.unit * 0.06) * (1 + (Math.random() * 2 - 1) * 0.02);
      const gain = ctx.createGain();
      gain.gain.value = volume * (phase === 'up' ? 0.55 : 1) * (1 + (Math.random() * 2 - 1) * 0.1);
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) pan.pan.value = traits.pan;
      source.connect(gain);
      (pan ? (gain.connect(pan), pan) : gain).connect(this.output);
      source.start(0);
      return true;
    } catch {
      return false;
    }
  }

  // ---------- Synthesis ----------
  playSynth(params: KeyboardSynthParams, volume: number, phase: KeyPhase, key: string): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.output || !this.noise) return false;
    try {
      strike(ctx, this.output, this.noise, ctx.currentTime, params, phase, key, volume);
      return true;
    } catch {
      return false;
    }
  }
}

/** Trims the leading silence and splits the sample's press click from its release click. */
function splitSample(
  ctx: BaseAudioContext,
  buf: AudioBuffer,
): { press: AudioBuffer; release: AudioBuffer | null } {
  const sr = buf.sampleRate;
  const d = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]!));
  let onset = 0;
  while (onset < d.length && Math.abs(d[onset]!) <= peak * 0.05) onset++;
  onset = Math.max(0, onset - Math.floor(sr * 0.002));
  const slice = (from: number, len: number) => {
    const n = Math.max(1, Math.min(len, buf.length - from));
    const out = ctx.createBuffer(buf.numberOfChannels, n, sr);
    const fade = Math.floor(sr * 0.012);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const src = buf.getChannelData(ch);
      const dst = out.getChannelData(ch);
      for (let i = 0; i < n; i++) dst[i] = src[from + i]! * (i > n - fade ? (n - i) / fade : 1);
    }
    return out;
  };
  // Second click (key coming back up): the loudest value between 80 and 200 ms after the press
  let best = -1;
  let bestValue = peak * 0.1;
  for (
    let i = onset + Math.floor(sr * 0.08);
    i < Math.min(d.length, onset + Math.floor(sr * 0.2));
    i++
  ) {
    if (Math.abs(d[i]!) > bestValue) {
      bestValue = Math.abs(d[i]!);
      best = i;
    }
  }
  return {
    press: slice(onset, Math.floor(sr * 0.075)),
    release:
      best > 0 ? slice(Math.max(0, best - Math.floor(sr * 0.004)), Math.floor(sr * 0.06)) : null,
  };
}

function envelope(param: AudioParam, t: number, peak: number, attack: number, decay: number) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

/**
 * A synthesized keystroke: contact (filtered noise), low case resonance (resonant noise + a soft
 * note that drops on impact), dull bottom-out thud, rub of the space bar stabilizers.
 */
export function strike(
  ctx: BaseAudioContext,
  destination: AudioNode,
  noise: AudioBuffer,
  t: number,
  P: KeyboardSynthParams,
  phase: KeyPhase,
  key: string,
  volume: number,
  random: () => number = Math.random,
) {
  const up = phase === 'up';
  const traits = keyTraits(key);
  const v = P.variation / 100;
  const jitter = (amount: number) => 1 + (random() * 2 - 1) * amount * v;
  const keyTone = 1 + (traits.unit - 0.5) * 0.1 * v;
  const shape = traits.shape;
  const pitchFactor =
    shape === 'space' ? P.spacePitch / 100 : shape === 'enter' ? 0.8 : shape === 'back' ? 0.9 : 1;
  const decay =
    (P.resonance / 1000) *
    (shape === 'space' ? 2 : shape === 'enter' ? 1.6 : shape === 'back' ? 1.25 : 1);
  const f = P.pitch * pitchFactor * keyTone * jitter(0.025) * (up ? 1.28 : 1);
  const level = (up ? P.release / 100 : 1) * jitter(0.12) * 0.36 * volume;
  if (level <= 0.0005) return;

  const out = ctx.createGain();
  out.gain.value = level;
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 9000 - (P.softness / 100) * 7000;
  lowpass.Q.value = 0.4;
  out.connect(lowpass);
  if (ctx.createStereoPanner) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = traits.pan * v;
    lowpass.connect(pan);
    pan.connect(destination);
  } else {
    lowpass.connect(destination);
  }

  // 1. Contact
  if (P.contact > 0) {
    const n1 = ctx.createBufferSource();
    n1.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = P.brightness * (up ? 1.2 : 1) * jitter(0.1);
    bp.Q.value = 0.55;
    const g = ctx.createGain();
    envelope(g.gain, t, 0.22 * 12 * (P.contact / 55) * (up ? 0.7 : 1), 0.0005, up ? 0.008 : 0.012);
    n1.connect(bp);
    bp.connect(g);
    g.connect(out);
    n1.start(t, random() * 0.5, 0.05);
  }

  // 2. Case resonance
  const body = P.body / 60;
  if (body > 0) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(f * 1.22, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.012);
    const g2 = ctx.createGain();
    envelope(g2.gain, t, 0.9 * 0.22 * body, 0.0015, up ? decay * 0.5 : decay);
    osc.connect(g2);
    g2.connect(out);
    osc.start(t);
    osc.stop(t + decay * 2 + 0.05);

    const nb = ctx.createBufferSource();
    nb.buffer = noise;
    const r1 = ctx.createBiquadFilter();
    r1.type = 'bandpass';
    r1.frequency.value = f * 1.05;
    r1.Q.value = 4.5;
    const r2 = ctx.createBiquadFilter();
    r2.type = 'bandpass';
    r2.frequency.value = f * 3.1;
    r2.Q.value = 3;
    const gb1 = ctx.createGain();
    envelope(gb1.gain, t, 0.9 * 1.3 * body, 0.001, up ? decay * 0.45 : decay * 0.85);
    const gb2 = ctx.createGain();
    envelope(gb2.gain, t, 0.9 * 0.7 * body, 0.0008, (up ? 0.4 : 0.7) * decay * 0.6);
    nb.connect(r1);
    r1.connect(gb1);
    gb1.connect(out);
    nb.connect(r2);
    r2.connect(gb2);
    gb2.connect(out);
    nb.start(t, random() * 0.5, decay * 2 + 0.05);
  }

  // 3. Dull bottom-out thud
  if (!up && P.thud > 0) {
    const n2 = ctx.createBufferSource();
    n2.buffer = noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const g4 = ctx.createGain();
    envelope(g4.gain, t + 0.002, 0.55 * (P.thud / 55), 0.002, 0.03);
    n2.connect(lp);
    lp.connect(g4);
    g4.connect(out);
    n2.start(t, random() * 0.5, 0.06);
  }

  // 4. Space bar stabilizers
  if (!up && shape === 'space' && P.stabilizers) {
    const n3 = ctx.createBufferSource();
    n3.buffer = noise;
    const bp3 = ctx.createBiquadFilter();
    bp3.type = 'bandpass';
    bp3.frequency.value = 700;
    bp3.Q.value = 1.2;
    const g5 = ctx.createGain();
    envelope(g5.gain, t + 0.016, 0.06, 0.002, 0.02);
    n3.connect(bp3);
    bp3.connect(g5);
    g5.connect(out);
    n3.start(t + 0.014, random() * 0.5, 0.05);
  }
}

// -------------------------------------------------------------------
// Sound measurements (sound studio and volume matching)
// -------------------------------------------------------------------
export interface KeyboardSoundMeasure {
  delayMs: number; // delay between the press and the sound
  highPct: number; // share of the energy above 4 kHz (rattle)
  peak: number; // peak, 100 % volume, before the limiter
  rms: number; // mean energy over the first 80 ms
  wave: number[]; // waveform of the first 200 ms (peaks per slice), for display
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j;
        const b = a + len / 2;
        const vr = re[b]! * cr - im[b]! * ci;
        const vi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - vr;
        im[b] = im[a]! - vi;
        re[a] = re[a]! + vr;
        im[a] = im[a]! + vi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** Offline render of a keystroke (reproducible randomness) and measurements. */
export async function measureKeyboardSound(
  params: KeyboardSynthParams,
  seed = 1,
): Promise<KeyboardSoundMeasure | null> {
  const OAC =
    typeof window !== 'undefined'
      ? window.OfflineAudioContext || (window as any).webkitOfflineAudioContext
      : null;
  if (!OAC) return null;
  const sr = 48000;
  const ctx: OfflineAudioContext = new OAC(1, Math.floor(sr * 0.3), sr);
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const noise = ctx.createBuffer(1, sr, sr);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = random() * 2 - 1;
  strike(ctx, ctx.destination, noise, 0, params, 'down', 'k', 1, random);
  const d = (await ctx.startRendering()).getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]!));
  const wave: number[] = [];
  const span = Math.floor((sr * 0.2) / 240);
  for (let i = 0; i < 240; i++) {
    let m = 0;
    for (let j = i * span; j < (i + 1) * span && j < d.length; j++)
      m = Math.max(m, Math.abs(d[j]!));
    wave.push(m);
  }
  if (peak === 0) return { delayMs: 0, highPct: 0, peak: 0, rms: 0, wave };
  let onset = 0;
  while (onset < d.length && Math.abs(d[onset]!) <= peak * 0.05) onset++;
  let energy = 0;
  const rmsEnd = Math.min(d.length, Math.floor(sr * 0.08));
  for (let i = 0; i < rmsEnd; i++) energy += d[i]! * d[i]!;
  // Highs: analysed in 21 ms slices from -5 to +150 ms (no erased attack, no artificial highs)
  const N = 1024;
  const hop = 256;
  let all = 0;
  let high = 0;
  for (
    let s0 = Math.max(0, onset - Math.floor(sr * 0.005));
    s0 <= Math.min(d.length - N, onset + Math.floor(sr * 0.15));
    s0 += hop
  ) {
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < N; i++)
      re[i] = d[s0 + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const e = re[k]! * re[k]! + im[k]! * im[k]!;
      all += e;
      if ((k * sr) / N > 4000) high += e;
    }
  }
  return {
    delayMs: (onset / sr) * 1000,
    highPct: all ? (high / all) * 100 : 0,
    peak,
    rms: Math.sqrt(energy / rmsEnd),
    wave,
  };
}

let referenceRms: Promise<number> | null = null;
/** Level to apply so a sound has the same energy as "Mécanique doux". */
export async function matchLoudness(params: KeyboardSynthParams): Promise<number> {
  const average = async (p: KeyboardSynthParams) => {
    let sum = 0;
    for (const seed of [3, 7, 11, 19]) sum += (await measureKeyboardSound(p, seed))?.rms ?? 0;
    return sum / 4;
  };
  referenceRms ??= average(MECANIQUE_DOUX);
  const [ref, own] = await Promise.all([referenceRms, average(params)]);
  if (!ref || !own) return 1;
  return Math.max(0.25, Math.min(3, ref / own));
}

// -------------------------------------------------------------------
// Fallback without Web Audio: fixed pool of audio elements (sample only)
// -------------------------------------------------------------------
class HTMLAudioSoundPlayer {
  private pools: Map<string, HTMLAudioElement[]> = new Map();
  private pointers: Map<string, number> = new Map();
  private readonly POOL_SIZE = 10;

  play(soundId: string, src: string, volume: number) {
    let pool = this.pools.get(soundId);
    if (!pool) {
      try {
        pool = Array.from({ length: this.POOL_SIZE }, () => {
          const a = new Audio(src);
          a.preload = 'auto';
          return a;
        });
        this.pools.set(soundId, pool);
      } catch {
        return;
      }
    }
    const index = this.pointers.get(soundId) || 0;
    this.pointers.set(soundId, (index + 1) % pool.length);
    const audio = pool[index];
    if (!audio) return;
    try {
      audio.volume = Math.max(0.01, Math.min(1, volume));
      audio.currentTime = 0;
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }
}

const NON_TYPING_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'CapsLock',
  'Tab',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
  'Insert',
  'Pause',
  'ScrollLock',
  'NumLock',
  'ContextMenu',
  'Dead',
  'Unidentified',
  'Process',
  'VolumeUp',
  'VolumeDown',
  'VolumeMute',
  'MediaPlayPause',
  'MediaTrackNext',
  'MediaTrackPrevious',
]);

/** Key that should make a sound (not a modifier, not a shortcut, except Paste). */
export function isSoundKey(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean {
  if (NON_TYPING_KEYS.has(e.key)) return false;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() !== 'v') return false;
  return true;
}

class KeyboardSoundEngine {
  private webAudio = new WebAudioSoundPlayer();
  private htmlAudio = new HTMLAudioSoundPlayer();
  private isInitialized = false;
  // Device setting, not an account one: silent while nobody is signed in (sign-in and sign-up screens)
  private sessionActive = false;
  private cachedSettings: KeyboardSoundSettings = getKeyboardSoundSettings();
  // Keys whose press made a sound: only their release makes one
  private pressed = new Set<string>();

  constructor() {
    this.preloadSamples();
    this.setupSettingsSync();
  }

  private setupSettingsSync() {
    if (typeof window === 'undefined') return;
    const refresh = () => {
      this.cachedSettings = getKeyboardSoundSettings();
    };
    window.addEventListener('kzzt:keyboard_sound_settings_changed', (e: Event) => {
      const detail = (e as CustomEvent<KeyboardSoundSettings>).detail;
      if (detail) this.cachedSettings = detail;
      else refresh();
    });
    window.addEventListener('storage', (e: StorageEvent) => {
      if (
        e.key === STORAGE_KEY_ENABLED ||
        e.key === STORAGE_KEY_VOLUME ||
        e.key === STORAGE_KEY_SOUND_ID
      )
        refresh();
    });
  }

  private preloadSamples() {
    if (typeof window === 'undefined') return;
    for (const option of KEYBOARD_SOUND_OPTIONS) {
      if (option.kind === 'sample') this.webAudio.preloadSample(option.id, option.b64, option.src);
    }
  }

  /**
   * Plays a keystroke.
   * @param force plays even if the sound is turned off (TESTER button, settings test area)
   * @param key key (sound character, left-right position, dedicated Space / Enter / Backspace sounds)
   * @param phase press or release
   */
  playKeystroke(
    soundId?: string,
    customVolume?: number,
    force = false,
    key = 'k',
    phase: KeyPhase = 'down',
  ) {
    const settings = this.cachedSettings;
    if (!settings.enabled && !force) return;
    // Sound deleted (or not loaded yet): default sound
    const option =
      allOptions.find((s) => s.id === (soundId || settings.soundId)) ??
      KEYBOARD_SOUND_OPTIONS.find((s) => s.id === DEFAULT_KEYBOARD_SOUND_ID)!;
    const rawVolume = customVolume !== undefined ? customVolume : settings.volume;
    const volumeLevel = force && rawVolume <= 0 ? 60 : rawVolume;
    if (volumeLevel <= 0) return;
    const volume = (volumeLevel / 100) * (option.level ?? 1);

    if (option.kind === 'synth' && option.params) {
      this.webAudio.playSynth(option.params, volume, phase, key);
      return;
    }
    if (this.webAudio.playSample(option.id, volume, phase, key)) return;
    // Fallback: full sample, press only
    if (phase === 'down' && option.src) {
      const src = option.b64 ? `data:audio/mp3;base64,${option.b64}` : option.src;
      this.htmlAudio.play(option.id, src, volume);
    }
  }

  /** Plays arbitrary settings (sound studio), at a given level. */
  playParams(params: KeyboardSynthParams, volume: number, phase: KeyPhase, key: string) {
    this.webAudio.playSynth(params, volume, phase, key);
  }

  /** Preview of a sound: press then release. */
  preview(soundId: string, volume: number) {
    this.playKeystroke(soundId, volume, true, 'k', 'down');
    setTimeout(() => this.playKeystroke(soundId, volume, true, 'k', 'up'), 95);
  }

  /** Sets up the global keystroke listener and audio recovery. */
  setSessionActive(active: boolean) {
    this.sessionActive = active;
    if (!active) this.pressed.clear();
  }

  initListener() {
    if (this.isInitialized || typeof window === 'undefined') return;
    this.isInitialized = true;

    const handleUserGesture = () => this.webAudio.unlock();
    window.addEventListener('pointerdown', handleUserGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', handleUserGesture, { capture: true, passive: true });

    const handleAppWake = () => {
      this.webAudio.recover();
      this.cachedSettings = getKeyboardSoundSettings();
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) handleAppWake();
    });
    window.addEventListener('focus', handleAppWake);
    // Sleep (harmless false alarm: the context is just recreated) or new audio output
    onAudioDisruption((reason) => {
      this.webAudio.markStale();
      if (reason === 'devicechange') handleAppWake();
    });

    const isTypingInTextField = (target: EventTarget | null): boolean => {
      let el = target instanceof HTMLElement ? target : null;
      if (!el && typeof document !== 'undefined') {
        el = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }
      if (!el) return false;
      // Areas that handle their own sound (settings test area)
      if (el.closest('[data-keyboard-sound="self"]')) return false;
      if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
      if (el instanceof HTMLInputElement) {
        if (el.readOnly || el.disabled) return false;
        return ['text', 'search', 'password', 'email', 'url', 'number', 'tel', ''].includes(
          (el.type || 'text').toLowerCase(),
        );
      }
      return Boolean(
        el.isContentEditable ||
        el.closest('[contenteditable]:not([contenteditable="false"])') ||
        el.closest('.cm-content, .cm-editor, [role="textbox"], [role="searchbox"]'),
      );
    };

    window.addEventListener(
      'keydown',
      (e: KeyboardEvent) => {
        this.webAudio.unlock();
        const settings = this.cachedSettings;
        if (
          !this.sessionActive ||
          !settings.enabled ||
          e.repeat ||
          !isTypingInTextField(e.target) ||
          !isSoundKey(e)
        )
          return;
        this.pressed.add(e.code || e.key);
        this.playKeystroke(settings.soundId, settings.volume, false, e.key, 'down');
      },
      { capture: true, passive: true },
    );
    window.addEventListener(
      'keyup',
      (e: KeyboardEvent) => {
        const id = e.code || e.key;
        if (!this.pressed.delete(id)) return;
        const settings = this.cachedSettings;
        if (!settings.enabled) return;
        this.playKeystroke(settings.soundId, settings.volume, false, e.key, 'up');
      },
      { capture: true, passive: true },
    );
    // Window left with a key held down: forget the keys in progress
    window.addEventListener('blur', () => this.pressed.clear());
  }
}

export const keyboardSound = new KeyboardSoundEngine();
