import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { expectedPositionMs, music, useMusic } from '../../lib/music/musicStore';
import {
  YouTubeEmbed,
  YT_FATAL_ERRORS,
  YT_STATE,
  youtubeEmbedUrl,
} from '../../lib/music/youtubeEmbed';
import { useTranslation } from 'react-i18next';

/**
 * The single YouTube player for the current listening session.
 *
 * It is created once, at page level, then laid over the visible slot
 * (<MusicVideoSlot>): the channel's large banner or the right panel. Moving an iframe in the page
 * would reload it and cut the sound; overlaying it avoids any cut when collapsing/expanding.
 *
 * YouTube requires a visible video: with no slot on screen, playback stops.
 */

const DRIFT_PLAYING_SEC = 2; // drift tolerated during playback before resyncing
const DRIFT_PAUSED_SEC = 1;
const GESTURE_DELAY_MS = 4_000; // playback that does not start: autoplay blocked
const NO_SLOT_GRACE_MS = 1_500;
// A video loaded into the existing player that never starts (YouTube reports no error
// in that case): with no known duration after this delay, it is considered unplayable
const DEAD_VIDEO_MS = 10_000;

// ---------- Slots where the video can show ----------
const slots = new Set<HTMLElement>();
const slotSubscribers = new Set<() => void>();
const notifySlots = () => slotSubscribers.forEach((fn) => fn());

/** The last mounted, visible slot wins. */
function activeSlot(): HTMLElement | null {
  const list = [...slots];
  for (let i = list.length - 1; i >= 0; i--) {
    const el = list[i]!;
    if (!el.isConnected) continue;
    const r = el.getBoundingClientRect();
    if (r.width >= 1 && r.height >= 1) return el;
  }
  return null;
}

/** Slot reserved for the video; the player positions itself on top of it. */
export function MusicVideoSlot({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    slots.add(el);
    notifySlots();
    return () => {
      slots.delete(el);
      notifySlots();
    };
  }, []);
  return <div ref={ref} className={`bg-black ${className}`} aria-hidden="true" />;
}

// Restart playback after a click (autoplay blocked by the browser)
let resumeImpl: (() => void) | null = null;
export function resumeMusicPlayback() {
  resumeImpl?.();
}

export function MusicPlayerHost() {
  const { t } = useTranslation();
  const { listening, states } = useMusic();
  const state = listening ? states[listening.channelId] : undefined;
  const track = state?.enabled ? state.current : null;
  const active = Boolean(listening && track);

  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const embedRef = useRef<YouTubeEmbed | null>(null);
  const loadedRef = useRef<{ trackId: string; videoId: string } | null>(null);
  const reportedRef = useRef<{ duration?: string; unavailable?: string; ended?: string }>({});
  const stateRef = useRef(state);
  stateRef.current = state;
  const [src, setSrc] = useState<string | null>(null);
  const [rect, setRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  // ---------- Creating / destroying the iframe ----------
  useEffect(() => {
    if (!active || !state?.current) {
      setSrc(null);
      loadedRef.current = null;
      music.setNeedsGesture(false);
      return;
    }
    if (!loadedRef.current) {
      loadedRef.current = { trackId: state.current.id, videoId: state.current.videoId };
      reportedRef.current = {};
      setSrc(youtubeEmbedUrl(state.current.videoId, expectedPositionMs(state) / 1000));
    }
  }, [active, state]);

  // ---------- Pilotage ----------
  useEffect(() => {
    const iframe = frameRef.current;
    if (!src || !iframe) return;
    let notPlayingSince: number | null = null;
    let lastInfoAt = 0;
    let loadedAt = Date.now();
    // Last command sent by the app to the player: the state changes that follow are ours
    let lastCmdAt = 0;
    // Play or pause requested by a click inside the video, while waiting for the server's answer
    let intent: { playing: boolean; until: number } | null = null;
    const cmd = (fn: () => void) => {
      lastCmdAt = Date.now();
      fn();
    };
    /** Wanted state: the server's, or the click in the video until the server has confirmed it. */
    const wantsPlaying = (serverPlaying: boolean) => {
      if (intent && (intent.playing === serverPlaying || Date.now() > intent.until)) intent = null;
      return intent ? intent.playing : serverPlaying;
    };

    // Volume applied to the player: device preference × automatic ducking (call, headphones
    // muted). Changes caused by ducking glide smoothly instead of jumping.
    let shownVolume: number | null = null;
    let fade: ReturnType<typeof setInterval> | null = null;
    let lastDuck = music.getSnapshot().duck;
    const applyVolume = () => {
      const { prefs: p, duck: d } = music.getSnapshot();
      const muted = p.muted || p.volume === 0 || d === 0;
      const target = muted ? 0 : Math.round(p.volume * d);
      const smooth = d !== lastDuck && shownVolume !== null;
      lastDuck = d;
      if (fade) clearInterval(fade);
      fade = null;
      if (muted) {
        embed.setMuted(true);
        shownVolume = target;
        return;
      }
      embed.setMuted(false);
      if (!smooth) {
        shownVolume = target;
        embed.setVolume(target);
        return;
      }
      const from = shownVolume ?? target;
      const steps = 12; // ≈ 600 ms
      let i = 0;
      fade = setInterval(() => {
        i++;
        shownVolume = Math.round(from + ((target - from) * i) / steps);
        embed.setVolume(shownVolume);
        if (i >= steps && fade) {
          clearInterval(fade);
          fade = null;
        }
      }, 50);
    };

    const sync = () => {
      const s = stateRef.current;
      const loaded = loadedRef.current;
      if (!s?.current || !loaded || !embed.isReady) return;
      const expected = expectedPositionMs(s) / 1000;

      // Next track: loaded into the same player, without recreating the iframe
      if (loaded.trackId !== s.current.id) {
        loadedRef.current = { trackId: s.current.id, videoId: s.current.videoId };
        reportedRef.current = {};
        embed.info = {};
        loadedAt = Date.now();
        intent = null;
        cmd(() => embed.load(s.current!.videoId, expected));
        if (!s.playing) setTimeout(() => cmd(() => embed.pause()), 300);
        notPlayingSince = null;
        return;
      }

      const info = embed.info;
      const ps = info.playerState;
      // Current position extrapolated from the player's last reading
      const local =
        typeof info.currentTime === 'number'
          ? info.currentTime +
            (ps === YT_STATE.PLAYING ? (performance.now() - lastInfoAt) / 1000 : 0)
          : null;

      if (wantsPlaying(s.playing)) {
        const silent = ps !== YT_STATE.PLAYING && ps !== YT_STATE.BUFFERING;
        if (
          silent &&
          !info.duration &&
          Date.now() - loadedAt > DEAD_VIDEO_MS &&
          reportedRef.current.unavailable !== loaded.trackId
        ) {
          reportedRef.current.unavailable = loaded.trackId;
          music.report(loaded.trackId, 'unavailable');
          return;
        }
        if (silent) {
          cmd(() => embed.play());
          if (notPlayingSince === null) notPlayingSince = Date.now();
          else if (Date.now() - notPlayingSince > GESTURE_DELAY_MS) music.setNeedsGesture(true);
        } else {
          notPlayingSince = null;
          music.setNeedsGesture(false);
        }
        if (
          ps === YT_STATE.PLAYING &&
          local !== null &&
          Math.abs(local - expected) > DRIFT_PLAYING_SEC &&
          !intent
        )
          cmd(() => embed.seek(expected));
      } else {
        notPlayingSince = null;
        music.setNeedsGesture(false);
        if (ps === YT_STATE.PLAYING || ps === YT_STATE.BUFFERING) cmd(() => embed.pause());
        if (local !== null && Math.abs(local - expected) > DRIFT_PAUSED_SEC && !intent)
          cmd(() => embed.seek(expected));
      }
    };

    const embed = new YouTubeEmbed(iframe, {
      onReady: () => {
        applyVolume();
        sync();
      },
      onInfo: (info, at) => {
        lastInfoAt = at;
        const s = stateRef.current;
        const loaded = loadedRef.current;
        // Real duration: the server uses it to move to the next track even if nobody reports the end
        if (s?.current && loaded?.trackId === s.current.id && info.duration && info.duration > 0) {
          const d = Math.round(info.duration);
          if (s.current.durationSec !== d && reportedRef.current.duration !== loaded.trackId) {
            reportedRef.current.duration = loaded.trackId;
            music.report(loaded.trackId, 'duration', d);
          }
        }
      },
      onState: (ps) => {
        const loaded = loadedRef.current;
        if (ps === YT_STATE.ENDED && loaded && reportedRef.current.ended !== loaded.trackId) {
          reportedRef.current.ended = loaded.trackId;
          music.report(loaded.trackId, 'ended');
          return;
        }
        // Play / pause clicked inside the video: same effect as the banner buttons,
        // for everyone (otherwise the sync would immediately undo the click)
        const s = stateRef.current;
        const listening = music.getSnapshot().listening;
        if (
          !s?.current ||
          !listening ||
          loaded?.trackId !== s.current.id ||
          Date.now() - lastCmdAt < 1500
        )
          return;
        const want = wantsPlaying(s.playing);
        const clicked =
          ps === YT_STATE.PLAYING && !want ? true : ps === YT_STATE.PAUSED && want ? false : null;
        if (clicked === null) return;
        intent = { playing: clicked, until: Date.now() + 4000 };
        void (clicked ? music.play(listening.channelId) : music.pause(listening.channelId)).then(
          (res) => {
            if (!res.ok) intent = null;
          },
        );
      },
      onError: (code) => {
        const loaded = loadedRef.current;
        if (
          YT_FATAL_ERRORS.has(code) &&
          loaded &&
          reportedRef.current.unavailable !== loaded.trackId
        ) {
          reportedRef.current.unavailable = loaded.trackId;
          music.report(loaded.trackId, 'unavailable');
        }
      },
    });
    embedRef.current = embed;
    resumeImpl = () => {
      cmd(() => embed.play());
      music.setNeedsGesture(false);
    };

    const timer = setInterval(sync, 1000);
    const unsub = music.subscribe(() => {
      applyVolume();
      sync();
    });
    return () => {
      clearInterval(timer);
      if (fade) clearInterval(fade);
      unsub();
      embed.destroy();
      embedRef.current = null;
      resumeImpl = null;
    };
  }, [src]);

  // ---------- Positioning over the visible slot ----------
  useEffect(() => {
    if (!active) {
      setRect(null);
      return;
    }
    let missingSince: number | null = null;
    const place = () => {
      const el = activeSlot();
      if (!el) {
        setRect(null);
        if (missingSince === null) missingSince = Date.now();
        else if (Date.now() - missingSince > NO_SLOT_GRACE_MS) music.unlisten();
        return;
      }
      missingSince = null;
      const r = el.getBoundingClientRect();
      setRect((p) =>
        p && p.top === r.top && p.left === r.left && p.width === r.width && p.height === r.height
          ? p
          : { top: r.top, left: r.left, width: r.width, height: r.height },
      );
    };
    place();
    const ro = new ResizeObserver(place);
    slots.forEach((el) => ro.observe(el));
    const onSlots = () => {
      ro.disconnect();
      slots.forEach((el) => ro.observe(el));
      place();
    };
    slotSubscribers.add(onSlots);
    // Scrolling, panels opening, animations: a simple periodic check on top
    const poll = setInterval(place, 300);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      ro.disconnect();
      slotSubscribers.delete(onSlots);
      clearInterval(poll);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [active]);

  if (!src) return null;
  return createPortal(
    <div
      className="fixed z-30 overflow-hidden bg-black"
      // With no visible slot (for a moment, while switching views), the player stays in
      // place but off screen; playback stops if it lasts
      style={
        rect
          ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
          : { top: -10000, left: 0, width: 356, height: 200 }
      }
    >
      <iframe
        ref={frameRef}
        src={src}
        title={
          track
            ? t('musicPlayerHost.youtubePlayer', { title: track.title })
            : t('musicPlayerHost.youtubePlayer2')
        }
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        className="w-full h-full border-0 block"
      />
    </div>,
    document.body,
  );
}
