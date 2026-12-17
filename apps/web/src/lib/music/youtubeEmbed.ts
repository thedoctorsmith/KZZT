/**
 * Drives an embedded YouTube player (youtube-nocookie) through messages, without loading the
 * official `iframe_api` script: the app's CSP allows no third-party script. This is the protocol that
 * script uses itself (enablejsapi=1 parameter).
 */

export const YT_ORIGIN = 'https://www.youtube-nocookie.com';

// YouTube player states
export const YT_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

// Error codes: 2 invalid id, 5 HTML5 playback impossible, 100 video deleted or
// private, 101 / 150 embedding forbidden by the author
export const YT_FATAL_ERRORS = new Set([2, 5, 100, 101, 150]);

export interface YouTubeInfo {
  playerState?: number;
  currentTime?: number;
  duration?: number;
  volume?: number;
  muted?: boolean;
}

export interface YouTubeEmbedEvents {
  onReady?: () => void;
  onState?: (state: number) => void;
  onInfo?: (info: YouTubeInfo, receivedAt: number) => void;
  onError?: (code: number) => void;
}

export function youtubeEmbedUrl(videoId: string, startSec: number): string {
  const params = new URLSearchParams({
    enablejsapi: '1',
    autoplay: '1',
    controls: '0',
    disablekb: '1',
    fs: '0',
    playsinline: '1',
    rel: '0',
    iv_load_policy: '3',
    start: String(Math.max(0, Math.floor(startSec))),
    origin: window.location.origin,
  });
  return `${YT_ORIGIN}/embed/${encodeURIComponent(videoId)}?${params}`;
}

/** Hooks up an already created YouTube iframe: listens to its messages and sends it commands. */
export class YouTubeEmbed {
  private ready = false;
  private handshake: ReturnType<typeof setInterval> | null = null;
  private readonly onMessage: (e: MessageEvent) => void;
  info: YouTubeInfo = {};

  constructor(
    private readonly iframe: HTMLIFrameElement,
    private readonly events: YouTubeEmbedEvents,
  ) {
    this.onMessage = (e: MessageEvent) => {
      // Only messages from THIS player, coming from YouTube, are taken into account
      if (e.origin !== YT_ORIGIN || e.source !== this.iframe.contentWindow) return;
      let data: { event?: string; info?: unknown };
      try {
        data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (!data || typeof data !== 'object') return;
      if (!this.ready && data.event) this.markReady();
      if (data.event === 'onReady') return;
      if (data.event === 'infoDelivery' && data.info && typeof data.info === 'object') {
        const info = data.info as YouTubeInfo;
        Object.assign(this.info, info);
        if (typeof info.playerState === 'number') this.events.onState?.(info.playerState);
        this.events.onInfo?.(this.info, performance.now());
      } else if (data.event === 'onStateChange' && typeof data.info === 'number') {
        this.info.playerState = data.info;
        this.events.onState?.(data.info);
      } else if (data.event === 'onError' && typeof data.info === 'number') {
        this.events.onError?.(data.info);
      }
    };
    window.addEventListener('message', this.onMessage);
    // The player only talks once we have announced ourselves, which we repeat until it answers
    const hello = () => this.post({ event: 'listening', id: 1, channel: 'widget' });
    iframe.addEventListener('load', hello);
    this.handshake = setInterval(hello, 250);
  }

  private markReady() {
    this.ready = true;
    if (this.handshake) clearInterval(this.handshake);
    this.handshake = null;
    this.events.onReady?.();
  }

  get isReady() {
    return this.ready;
  }

  private post(msg: object) {
    this.iframe.contentWindow?.postMessage(JSON.stringify(msg), YT_ORIGIN);
  }

  command(func: string, args: unknown[] = []) {
    this.post({ event: 'command', func, args, id: 1, channel: 'widget' });
  }

  play() {
    this.command('playVideo');
  }
  pause() {
    this.command('pauseVideo');
  }
  seek(sec: number) {
    this.command('seekTo', [Math.max(0, sec), true]);
  }
  load(videoId: string, startSec: number) {
    this.command('loadVideoById', [{ videoId, startSeconds: Math.max(0, startSec) }]);
  }
  setVolume(percent: number) {
    this.command('setVolume', [Math.round(Math.max(0, Math.min(100, percent)))]);
  }
  setMuted(muted: boolean) {
    this.command(muted ? 'mute' : 'unMute');
  }

  destroy() {
    window.removeEventListener('message', this.onMessage);
    if (this.handshake) clearInterval(this.handshake);
  }
}
