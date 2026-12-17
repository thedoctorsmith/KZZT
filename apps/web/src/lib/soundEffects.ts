/**
 * App sound effects (preloaded MP3 files)
 *
 * - enter_server.mp3         : joining a voice channel / server
 * - leave_server.mp3         : leaving a voice channel / server
 * - new_message.mp3          : new message received
 * - share_screen.mp3         : screen sharing started
 * - stop_sharing_screen.mp3  : screen sharing stopped
 * - actions.mp3              : UI actions (mute, deafen, etc.)
 * - update.mp3               : an update is available
 * - updating.mp3             : update in progress (loops, with a fade out)
 * - keyboard.mp3             : mechanical keyboard typing sound
 */
import { getVoiceSettings } from './audioSettings';
import { getRingtone, makeTone, type Ringtone, type RingtoneId } from './ringtones';

class SoundEffects {
  private audioElements: Map<string, HTMLAudioElement> = new Map();
  private updatingAudio: HTMLAudioElement | null = null;
  // Private call ringtone (incoming) and waiting tone (outgoing), generated: no file
  private ringCtx: AudioContext | null = null;
  private ringTimer: ReturnType<typeof setInterval> | null = null;
  /** True when the current sound is a settings preview (not a ringing call) */
  private ringIsPreview = false;
  private updatingFadeInterval: any = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.registerSound('join', '/sounds/enter_server.mp3');
      this.registerSound('leave', '/sounds/leave_server.mp3');
      this.registerSound('message', '/sounds/new_message.mp3');
      this.registerSound('screenShare', '/sounds/share_screen.mp3');
      this.registerSound('stopScreenShare', '/sounds/stop_sharing_screen.mp3');
      this.registerSound('action', '/sounds/actions.mp3');
      this.registerSound('actions', '/sounds/actions.mp3');
      this.registerSound('update', '/sounds/update.mp3');
      this.registerSound('updating', '/sounds/updating.mp3');
      this.registerSound('keyboard', '/sounds/keyboard.mp3');
    }
  }

  private registerSound(name: string, src: string) {
    try {
      const audio = new Audio(src);
      audio.preload = 'auto';
      this.audioElements.set(name, audio);
    } catch (e) {
      console.warn(`[SoundEffects] Impossible de précharger ${name} (${src}):`, e);
    }
  }

  private playSound(name: string, volume = 0.5) {
    if (typeof window === 'undefined') return;

    try {
      const baseAudio = this.audioElements.get(name);
      if (!baseAudio) {
        const audio = new Audio(`/sounds/${name}.mp3`);
        audio.volume = volume;
        audio.play().catch(() => {});
        return;
      }

      // Clone the audio element to allow simultaneous playback without cutting off
      const clone = baseAudio.cloneNode(true) as HTMLAudioElement;
      clone.volume = volume;
      clone.play().catch((err) => {
        // When the browser blocks autoplay (before the first user interaction)
        console.debug(`[SoundEffects] Lecture sonore '${name}' ignorée :`, err);
      });
    } catch (err) {
      console.debug(`[SoundEffects] Erreur lors de la lecture de '${name}' :`, err);
    }
  }

  /**
   * Plays the join sound ("enter_server.mp3")
   */
  playJoin() {
    this.playSound('join', 0.6);
  }

  /**
   * Plays the leave sound ("leave_server.mp3")
   */
  playLeave() {
    this.playSound('leave', 0.6);
  }

  /**
   * Plays the new message sound ("new_message.mp3")
   */
  playNewMessage() {
    this.playSound('message', 0.7);
  }

  /**
   * Plays the screen sharing start sound ("share_screen.mp3")
   */
  playScreenShare() {
    this.playSound('screenShare', 0.65);
  }

  /**
   * Plays the screen sharing stop sound ("stop_sharing_screen.mp3")
   */
  playStopScreenShare() {
    this.playSound('stopScreenShare', 0.65);
  }

  /**
   * Plays the action sound for the mic toggle (mute/unmute)
   */
  playMute(_isMuted?: boolean) {
    this.playSound('actions', 0.45);
  }

  /**
   * Plays the action sound for deafen/undeafen
   */
  playDeafen(_isDeafened?: boolean) {
    this.playSound('actions', 0.45);
  }

  /**
   * Push-to-talk: a discreet click at the start and end of speech
   */
  playPushToTalk() {
    this.playSound('actions', 0.2);
  }

  /**
   * Plays the generic action sound ("actions.mp3")
   */
  playAction() {
    this.playSound('actions', 0.45);
  }

  /**
   * Plays the mechanical typing sound ("keyboard.mp3")
   */
  playKeyboard(volume = 0.5) {
    this.playSound('keyboard', volume);
  }

  /**
   * Plays the notification sound when an update arrives in real time ("update.mp3")
   */
  playUpdate() {
    this.playSound('update', 0.65);
  }

  /**
   * Private call ringing loop. "incoming": the ringtone chosen in Settings › Voice,
   * at its volume; "outgoing": a discreet low beep every 3 s (the call is ringing on the friend's side).
   */
  startRing(kind: 'incoming' | 'outgoing') {
    if (typeof window === 'undefined') return;
    this.stopRing();
    const settings = getVoiceSettings();
    const ringtone: Ringtone =
      kind === 'incoming'
        ? getRingtone(settings.ringtone)
        : {
            id: 'signal',
            label: '',
            description: '',
            periodMs: 3000,
            pattern: (tone, t) => {
              tone(t, 440, 0.35, 0.05);
              tone(t + 0.45, 440, 0.35, 0.05);
            },
          };
    const volume = kind === 'incoming' ? settings.ringtoneVolume / 100 : 1;
    if (!ringtone.periodMs || volume <= 0) return;
    const ctx = this.openRingContext();
    if (!ctx) return;
    const tone = makeTone(ctx, volume);
    const pattern = () => {
      if (ctx.state !== 'closed') ringtone.pattern(tone, ctx.currentTime + 0.02);
    };
    pattern();
    this.ringTimer = setInterval(pattern, ringtone.periodMs);
  }

  /** Ringtone preview in the settings: a single pattern (stops the current ringtone). */
  previewRingtone(id: RingtoneId, volumePercent: number) {
    if (typeof window === 'undefined') return;
    // A real ringing call is never interrupted by a preview
    if (this.ringTimer) return;
    this.stopRing();
    this.ringIsPreview = true;
    const ringtone = getRingtone(id);
    if (!ringtone.periodMs || volumePercent <= 0) return;
    const ctx = this.openRingContext();
    if (!ctx) return;
    ringtone.pattern(makeTone(ctx, volumePercent / 100), ctx.currentTime + 0.02);
  }

  private openRingContext(): AudioContext | null {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx: AudioContext = new Ctx();
      this.ringCtx = ctx;
      ctx.resume().catch(() => {});
      return ctx;
    } catch (err) {
      console.debug('[SoundEffects] Sonnerie indisponible :', err);
      return null;
    }
  }

  /** Stops the settings preview, without touching a ringing call. */
  stopRingPreview() {
    if (this.ringIsPreview) this.stopRing();
  }

  stopRing() {
    this.ringIsPreview = false;
    if (this.ringTimer) {
      clearInterval(this.ringTimer);
      this.ringTimer = null;
    }
    if (this.ringCtx) {
      this.ringCtx.close().catch(() => {});
      this.ringCtx = null;
    }
  }

  /**
   * Starts looping the update install / reload sound ("updating.mp3")
   */
  playUpdating() {
    if (typeof window === 'undefined') return;

    try {
      if (this.updatingFadeInterval) {
        clearInterval(this.updatingFadeInterval);
        this.updatingFadeInterval = null;
      }

      if (!this.updatingAudio) {
        this.updatingAudio = new Audio('/sounds/updating.mp3');
      }

      this.updatingAudio.loop = true;
      this.updatingAudio.volume = 0.6;
      this.updatingAudio.currentTime = 0;
      this.updatingAudio.play().catch((err) => {
        console.debug('[SoundEffects] Lecture sonore "updating" ignorée :', err);
      });
    } catch (err) {
      console.debug('[SoundEffects] Erreur lors de la lecture de "updating" :', err);
    }
  }

  /**
   * Stops the update sound with a fade-out
   */
  stopUpdating(fadeDurationMs = 700): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !this.updatingAudio) {
        resolve();
        return;
      }

      if (this.updatingFadeInterval) {
        clearInterval(this.updatingFadeInterval);
        this.updatingFadeInterval = null;
      }

      const audio = this.updatingAudio;
      const initialVolume = audio.volume;
      const stepMs = 50;
      const steps = Math.max(1, Math.floor(fadeDurationMs / stepMs));
      const volumeStep = initialVolume / steps;
      let currentStep = 0;

      this.updatingFadeInterval = setInterval(() => {
        currentStep++;
        const nextVolume = Math.max(0, initialVolume - volumeStep * currentStep);
        audio.volume = nextVolume;

        if (currentStep >= steps || nextVolume <= 0) {
          clearInterval(this.updatingFadeInterval);
          this.updatingFadeInterval = null;
          try {
            audio.pause();
            audio.currentTime = 0;
          } catch {}
          if (this.updatingAudio === audio) {
            this.updatingAudio = null;
          }
          resolve();
        }
      }, stepMs);
    });
  }
}

export const soundEffects = new SoundEffects();
