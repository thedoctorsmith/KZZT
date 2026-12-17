/**
 * Ringtones for incoming private calls, generated on the fly (Web Audio): no file to download.
 * Each ringtone is a short pattern replayed every `periodMs` while the call is ringing.
 */
import i18n from '../i18n';
export type RingtoneId =
  'signal' | 'arcade' | 'synthwave' | 'radar' | 'retro' | 'discret' | 'silent';

/** Plays a note: start (audio context time), frequency, duration (s), volume, waveform. */
type Tone = (
  at: number,
  freq: number,
  duration: number,
  volume: number,
  wave?: OscillatorType,
) => void;

export interface Ringtone {
  id: RingtoneId;
  label: string;
  description: string;
  periodMs: number;
  pattern: (tone: Tone, t: number) => void;
}

export const DEFAULT_RINGTONE: RingtoneId = 'signal';

export const RINGTONES: Ringtone[] = [
  {
    id: 'signal',
    label: 'Signal',
    get description() {
      return i18n.t('ringtones.risingDoubleBeepTheOriginal');
    },
    periodMs: 2000,
    pattern: (tone, t) => {
      tone(t, 880, 0.14, 0.12);
      tone(t + 0.18, 1320, 0.2, 0.12);
      tone(t + 0.6, 880, 0.14, 0.12);
      tone(t + 0.78, 1320, 0.2, 0.12);
    },
  },
  {
    id: 'arcade',
    label: 'Arcade',
    get description() {
      return i18n.t('ringtones.n8BitArpeggioLikeAn');
    },
    periodMs: 1800,
    pattern: (tone, t) => {
      [523, 659, 784, 1047].forEach((f, i) => {
        tone(t + i * 0.08, f, 0.07, 0.08);
        tone(t + 0.5 + i * 0.08, f, 0.07, 0.08);
      });
    },
  },
  {
    id: 'synthwave',
    label: 'Synthwave',
    get description() {
      return i18n.t('ringtones.slowSoftChordRetroPad');
    },
    periodMs: 2600,
    pattern: (tone, t) => {
      [220, 277, 330, 440].forEach((f, i) => tone(t + i * 0.2, f, 0.5, 0.22, 'triangle'));
    },
  },
  {
    id: 'radar',
    label: 'Radar',
    get description() {
      return i18n.t('ringtones.sonarEchoLongAndMuffled');
    },
    periodMs: 2000,
    pattern: (tone, t) => {
      tone(t, 1400, 0.9, 0.22, 'sine');
      tone(t + 0.35, 1400, 0.6, 0.06, 'sine');
    },
  },
  {
    id: 'retro',
    get label() {
      return i18n.t('ringtones.retroPhone');
    },
    get description() {
      return i18n.t('ringtones.trillOfAnOldRotary');
    },
    periodMs: 3000,
    pattern: (tone, t) => {
      for (let i = 0; i < 12; i++) {
        tone(t + i * 0.05, i % 2 ? 1000 : 800, 0.045, 0.1, 'triangle');
        tone(t + 0.8 + i * 0.05, i % 2 ? 1000 : 800, 0.045, 0.1, 'triangle');
      }
    },
  },
  {
    id: 'discret',
    get label() {
      return i18n.t('ringtones.discreet');
    },
    get description() {
      return i18n.t('ringtones.twoSoftNotesForThe');
    },
    periodMs: 3000,
    pattern: (tone, t) => {
      tone(t, 660, 0.12, 0.1, 'sine');
      tone(t + 0.16, 880, 0.18, 0.1, 'sine');
    },
  },
  {
    id: 'silent',
    get label() {
      return i18n.t('ringtones.silent');
    },
    get description() {
      return i18n.t('ringtones.noSoundOnlyTheCall');
    },
    periodMs: 0,
    pattern: () => {},
  },
];

export function getRingtone(id: string | undefined): Ringtone {
  return RINGTONES.find((r) => r.id === id) ?? RINGTONES.find((r) => r.id === DEFAULT_RINGTONE)!;
}

/** Note with a short envelope (15 ms attack, exponential decay) on the given context. */
export function makeTone(ctx: AudioContext, gainFactor: number): Tone {
  return (at, freq, duration, volume, wave = 'square') => {
    const v = Math.max(0.0002, volume * gainFactor);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(v, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  };
}
