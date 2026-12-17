import { useSyncExternalStore } from 'react';
import type { MusicAckError, MusicActivity, MusicState } from '@kzzt/shared';
import { socket } from '../socket';
import i18n from '../../i18n';

/**
 * Client-side shared music state.
 *
 * The server is authoritative: we keep the latest version received for each channel and compute the
 * position from the server clock (offset measured on every state read).
 * Only one channel is listened to at a time; it can differ from the displayed channel (the
 * music keeps playing while browsing the same server).
 */

export type MusicResult = { ok: true; message?: string } | MusicAckError;
export type StopReason = 'disabled' | 'deleted' | 'removed' | 'server_left';

export interface MusicPrefs {
  volume: number; // 0–100, specific to this device
  muted: boolean;
  folded: boolean; // collapsed banner (large screen)
}

export interface MusicSnapshot {
  states: Record<string, MusicState>;
  listening: { channelId: string; serverId: string } | null;
  prefs: MusicPrefs;
  // Factor applied to the volume (automatic ducking during voice)
  duck: number;
  // Autoplay blocked by the browser: a click is needed
  needsGesture: boolean;
  lastStop: { channelId: string; reason: StopReason; at: number } | null;
  // Channels where a track is playing (icon in the channel list)
  activity: Record<string, MusicActivity>;
  // Right panel tab: members or queue
  panelTab: 'members' | 'queue';
}

const PREFS_KEY = 'kzzt.music.prefs';
/** Music volume during voice, a call or a ringtone (fraction of the chosen volume). */
export const MUSIC_DUCK_IN_CALL = 0.3;
const ACK_TIMEOUT_MS = 10_000;

function loadPrefs(): MusicPrefs {
  const prefs: MusicPrefs = { volume: 70, muted: false, folded: false };
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    if (typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 100)
      prefs.volume = Math.round(raw.volume);
    if (typeof raw.muted === 'boolean') prefs.muted = raw.muted;
    if (typeof raw.folded === 'boolean') prefs.folded = raw.folded;
  } catch {}
  return prefs;
}

let snap: MusicSnapshot = {
  states: {},
  listening: null,
  prefs: loadPrefs(),
  duck: 1,
  needsGesture: false,
  lastStop: null,
  activity: {},
  panelTab: 'members',
};
const subscribers = new Set<() => void>();
const set = (patch: Partial<MusicSnapshot>) => {
  snap = { ...snap, ...patch };
  subscribers.forEach((fn) => fn());
};

// Server clock − local clock offset, measured on the shortest round trip
let clockOffset = 0;
let bestRtt = Infinity;
export const serverNow = () => Date.now() + clockOffset;

/** Expected position (ms) of a state's current track. */
export function expectedPositionMs(state: MusicState): number {
  if (!state.current) return 0;
  const pos = state.positionMs + (state.playing ? serverNow() - state.serverTime : 0);
  const max = state.current.durationSec ? state.current.durationSec * 1000 : Infinity;
  return Math.max(0, Math.min(pos, max));
}

function accept(state: MusicState) {
  const prev = snap.states[state.channelId];
  // States can arrive out of order: keep the most recent
  if (
    prev &&
    (state.version < prev.version ||
      (state.version === prev.version && state.serverTime < prev.serverTime))
  )
    return;
  const patch: Partial<MusicSnapshot> = {
    states: { ...snap.states, [state.channelId]: state },
    activity: withActivity({
      channelId: state.channelId,
      serverId: state.serverId,
      hasTrack: state.enabled && !!state.current,
      playing: state.enabled && state.playing,
      listenerCount: state.listeners.length,
    }),
  };
  if (!state.enabled && snap.listening?.channelId === state.channelId) {
    patch.listening = null;
    patch.lastStop = { channelId: state.channelId, reason: 'disabled', at: Date.now() };
  }
  set(patch);
}

function withActivity(a: MusicActivity): Record<string, MusicActivity> {
  const next = { ...snap.activity };
  if (a.hasTrack) next[a.channelId] = a;
  else delete next[a.channelId];
  return next;
}

const isError = (r: unknown): r is MusicAckError =>
  !!r && typeof r === 'object' && (r as MusicAckError).ok === false;

function withAck<T>(emit: (ack: (res: T) => void) => void): Promise<T | MusicAckError> {
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false, error: i18n.t('musicStore.connectionLostActionNotPossible') });
      return;
    }
    const timer = setTimeout(
      () => resolve({ ok: false, error: i18n.t('musicStore.theServerIsNotResponding') }),
      ACK_TIMEOUT_MS,
    );
    emit((res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

// Channels whose state is tracked (displayed), with a reference count
const watched = new Map<string, number>();

async function fetchState(channelId: string): Promise<MusicState | null> {
  const t0 = Date.now();
  const res = await withAck<MusicState | MusicAckError>((ack) =>
    socket.emit('music:get', { channelId }, ack),
  );
  if (isError(res)) return null;
  const rtt = Date.now() - t0;
  // Keep the measurement from the fastest round trip (the most accurate)
  if (rtt <= bestRtt) {
    bestRtt = rtt;
    clockOffset = res.serverTime - (t0 + rtt / 2);
  }
  accept(res);
  return res;
}

export const music = {
  /** Tracks the music state of a displayed channel. Returns the function to stop. */
  watch(channelId: string): () => void {
    watched.set(channelId, (watched.get(channelId) ?? 0) + 1);
    void fetchState(channelId);
    return () => {
      const n = (watched.get(channelId) ?? 1) - 1;
      if (n <= 0) watched.delete(channelId);
      else watched.set(channelId, n);
    };
  },

  async listen(channelId: string, serverId: string): Promise<MusicResult> {
    const res = await withAck<MusicResult>((ack) =>
      socket.emit('music:listen', { channelId }, ack),
    );
    if (res.ok) {
      set({ listening: { channelId, serverId }, lastStop: null });
      void fetchState(channelId);
    }
    return res;
  },

  unlisten() {
    const current = snap.listening;
    if (!current) return;
    socket.emit('music:unlisten', { channelId: current.channelId });
    set({ listening: null, needsGesture: false });
  },

  add: (channelId: string, url: string) =>
    withAck<MusicResult>((ack) => socket.emit('music:add', { channelId, url }, ack)),
  remove: (channelId: string, trackId: string) =>
    withAck<MusicResult>((ack) => socket.emit('music:remove', { channelId, trackId }, ack)),
  move: (channelId: string, trackId: string, toIndex: number) =>
    withAck<MusicResult>((ack) => socket.emit('music:move', { channelId, trackId, toIndex }, ack)),
  playNow: (channelId: string, trackId: string) =>
    withAck<MusicResult>((ack) => socket.emit('music:play_now', { channelId, trackId }, ack)),
  skip: (channelId: string, trackId: string) =>
    withAck<MusicResult>((ack) => socket.emit('music:skip', { channelId, trackId }, ack)),
  play: (channelId: string) =>
    withAck<MusicResult>((ack) => socket.emit('music:play', { channelId }, ack)),
  pause: (channelId: string) =>
    withAck<MusicResult>((ack) => socket.emit('music:pause', { channelId }, ack)),
  seek: (channelId: string, trackId: string, positionMs: number) =>
    withAck<MusicResult>((ack) =>
      socket.emit('music:seek', { channelId, trackId, positionMs }, ack),
    ),

  /** Reports from the player (end, unplayable video, duration). */
  report(trackId: string, event: 'ended' | 'unavailable' | 'duration', durationSec?: number) {
    const current = snap.listening;
    if (!current || !socket.connected) return;
    socket.emit('music:report', { channelId: current.channelId, trackId, event, durationSec });
  },

  setPrefs(patch: Partial<MusicPrefs>) {
    const prefs = { ...snap.prefs, ...patch };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {}
    set({ prefs });
  },

  setPanelTab(panelTab: 'members' | 'queue') {
    if (panelTab !== snap.panelTab) set({ panelTab });
  },

  /** Music activity in a server's channels (when the server is opened). */
  loadServerActivity(serverId: string) {
    if (!socket.connected) return;
    socket.emit('music:server_activity', { serverId }, (list) => {
      const next = Object.fromEntries(
        Object.entries(snap.activity).filter(([, a]) => a.serverId !== serverId),
      );
      for (const a of Array.isArray(list) ? list : []) next[a.channelId] = a;
      set({ activity: next });
    });
  },

  setDuck(duck: number) {
    if (duck !== snap.duck) set({ duck });
  },

  setNeedsGesture(needsGesture: boolean) {
    if (needsGesture !== snap.needsGesture) set({ needsGesture });
  },

  /** Stops listening if it belongs to this server (server left, kicked, deleted). */
  leaveServer(serverId: string) {
    if (snap.listening?.serverId !== serverId) return;
    const { channelId } = snap.listening;
    music.unlisten();
    set({ lastStop: { channelId, reason: 'server_left', at: Date.now() } });
  },

  /** Account sign-out: forget everything except the device preferences. */
  reset() {
    if (snap.listening && socket.connected)
      socket.emit('music:unlisten', { channelId: snap.listening.channelId });
    watched.clear();
    set({
      states: {},
      listening: null,
      needsGesture: false,
      lastStop: null,
      activity: {},
      panelTab: 'members',
    });
  },

  getSnapshot: () => snap,
  subscribe(fn: () => void) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  },
};

export function useMusic(): MusicSnapshot {
  return useSyncExternalStore(music.subscribe, music.getSnapshot);
}

// ---------- Realtime ----------
socket.on('music:state', (state) => accept(state));
socket.on('music:activity', (a) => set({ activity: withActivity(a) }));
socket.on('music:listen_stopped', ({ channelId, reason }) => {
  if (snap.listening?.channelId !== channelId) return;
  set({ listening: null, needsGesture: false, lastStop: { channelId, reason, at: Date.now() } });
});
// After a network drop or a server restart: resubscribe and re-read the states
socket.on('connect', () => {
  bestRtt = Infinity; // the clock may have changed during the drop (sleep)
  const current = snap.listening;
  if (current) {
    void withAck<MusicResult>((ack) =>
      socket.emit('music:listen', { channelId: current.channelId }, ack),
    ).then((res) => {
      if (!res.ok && snap.listening?.channelId === current.channelId) {
        set({
          listening: null,
          needsGesture: false,
          lastStop: { channelId: current.channelId, reason: 'removed', at: Date.now() },
        });
      }
    });
  }
  const ids = new Set([...watched.keys(), ...(current ? [current.channelId] : [])]);
  ids.forEach((id) => void fetchState(id));
});
socket.on('server:removed', ({ serverId }) => music.leaveServer(serverId));
socket.on('server:deleted', ({ serverId }) => music.leaveServer(serverId));
