import { and, asc, desc, eq, isNotNull, max, notInArray, sql } from 'drizzle-orm';
import type {
  MusicActivity,
  MusicLogAction,
  MusicLogEntry,
  MusicState,
  MusicTrack,
} from '@kzzt/shared';
import { MUSIC_QUEUE_LIMIT } from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { UserError } from '../config/publicError.js';

/**
 * Shared music in a text channel.
 *
 * The server is authoritative: the queue, the current track and the start time are in the database, and
 * each action locks the channel's state row (SELECT … FOR UPDATE) while it applies.
 * Two simultaneous clicks therefore go one after the other, even with several API instances.
 */

const LOG_KEEP = 50;
const LOG_SENT = 20;
const MAX_DURATION_SEC = 24 * 3600;

/** Error that can be shown to the member as is. */
export type MusicAction =
  | { type: 'add'; videoId: string; title: string; author: string | null }
  | { type: 'remove'; trackId: string }
  | { type: 'move'; trackId: string; toIndex: number }
  | { type: 'play_now'; trackId: string }
  | { type: 'skip'; trackId: string }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; trackId: string; positionMs: number }
  // Reports from players and from the server (no author in the log)
  | { type: 'ended'; trackId: string; fromTimer?: boolean }
  | { type: 'unavailable'; trackId: string }
  | { type: 'duration'; trackId: string; durationSec: number }
  | { type: 'auto_pause' }
  | { type: 'auto_resume' };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type StateRow = typeof schema.channelMusicState.$inferSelect;
type TrackRow = typeof schema.channelMusicTracks.$inferSelect;

export interface MusicChannel {
  id: string;
  serverId: string;
  name: string;
  type: 'TEXT' | 'VOICE';
  musicEnabled: boolean;
}

const positionOf = (
  s: Pick<StateRow, 'playing' | 'startedAt' | 'pausedPositionMs'>,
  now: number,
) => (s.playing && s.startedAt ? Math.max(0, now - s.startedAt.getTime()) : s.pausedPositionMs);

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export class MusicService {
  static async getChannel(channelId: string): Promise<MusicChannel | null> {
    const c = await db.query.channels.findFirst({
      where: eq(schema.channels.id, channelId),
      columns: { id: true, serverId: true, name: true, type: true, musicEnabled: true },
    });
    return c ?? null;
  }

  /**
   * Applies an action in a locked transaction.
   * @param listenerCount current listeners: with nobody, playback starts automatically paused.
   * @returns changed = the state changed (to broadcast); message = feedback for the action's author.
   */
  static async apply(
    channelId: string,
    actorId: string | null,
    action: MusicAction,
    listenerCount: number,
  ): Promise<{ changed: boolean; message?: string }> {
    return db.transaction(async (tx) => {
      const [channel] = await tx
        .select({ type: schema.channels.type, musicEnabled: schema.channels.musicEnabled })
        .from(schema.channels)
        .where(eq(schema.channels.id, channelId));
      if (!channel) throw new UserError('Salon introuvable.');
      const systemAction = [
        'ended',
        'unavailable',
        'duration',
        'auto_pause',
        'auto_resume',
      ].includes(action.type);
      if (!systemAction && (channel.type !== 'TEXT' || !channel.musicEnabled)) {
        throw new UserError('La musique est désactivée dans ce salon.');
      }

      await tx.insert(schema.channelMusicState).values({ channelId }).onConflictDoNothing();
      const [state] = await tx
        .select()
        .from(schema.channelMusicState)
        .where(eq(schema.channelMusicState.channelId, channelId))
        .for('update');
      if (!state) throw new UserError('État de la musique introuvable.');

      const tracks = await tx
        .select()
        .from(schema.channelMusicTracks)
        .where(eq(schema.channelMusicTracks.channelId, channelId))
        .orderBy(asc(schema.channelMusicTracks.position));
      const current = tracks.find((t) => t.id === state.currentTrackId) ?? null;
      const queue = tracks.filter((t) => t.id !== state.currentTrackId);
      const now = Date.now();
      const listening = listenerCount > 0;

      const next: Partial<StateRow> = {};
      let log: {
        action: MusicLogAction;
        title: string | null;
        detail?: string | null;
        system?: boolean;
      } | null = null;
      let message: string | undefined;

      // Move on to the next track in the queue (the current track is removed)
      const advance = async (keepPlaying: boolean) => {
        if (current)
          await tx
            .delete(schema.channelMusicTracks)
            .where(eq(schema.channelMusicTracks.id, current.id));
        const following = queue[0] ?? null;
        Object.assign(next, startTrack(following, keepPlaying));
      };
      const startTrack = (track: TrackRow | null, play: boolean): Partial<StateRow> =>
        track
          ? {
              currentTrackId: track.id,
              startedAt: new Date(now),
              pausedPositionMs: 0,
              playing: play && listening,
              autoPaused: play && !listening,
            }
          : {
              currentTrackId: null,
              startedAt: null,
              pausedPositionMs: 0,
              playing: false,
              autoPaused: false,
            };
      const wantsPlay = state.playing || state.autoPaused;

      switch (action.type) {
        case 'add': {
          if (tracks.length >= MUSIC_QUEUE_LIMIT) {
            throw new UserError(
              `La file est pleine (${MUSIC_QUEUE_LIMIT} morceaux). Retirez-en avant d'en ajouter.`,
            );
          }
          const [{ value: maxPos } = { value: 0 }] = await tx
            .select({ value: max(schema.channelMusicTracks.position) })
            .from(schema.channelMusicTracks)
            .where(eq(schema.channelMusicTracks.channelId, channelId));
          const [row] = await tx
            .insert(schema.channelMusicTracks)
            .values({
              channelId,
              videoId: action.videoId,
              title: action.title.slice(0, 200),
              author: action.author?.slice(0, 120) ?? null,
              addedBy: actorId,
              position: (maxPos ?? 0) + 1,
            })
            .returning();
          if (!current && row) Object.assign(next, startTrack(row, true));
          log = { action: 'ADD', title: action.title };
          message = current
            ? `« ${action.title} » ajouté en fin de file.`
            : `« ${action.title} » lancé.`;
          break;
        }
        case 'remove': {
          const track = tracks.find((t) => t.id === action.trackId);
          if (!track)
            return { changed: false, message: 'Ce morceau n’est déjà plus dans la file.' };
          if (track.id === current?.id) await advance(wantsPlay);
          else
            await tx
              .delete(schema.channelMusicTracks)
              .where(eq(schema.channelMusicTracks.id, track.id));
          log = { action: 'REMOVE', title: track.title };
          break;
        }
        case 'move': {
          const from = queue.findIndex((t) => t.id === action.trackId);
          if (from < 0)
            return { changed: false, message: 'Ce morceau n’est déjà plus dans la file.' };
          const to = Math.max(0, Math.min(queue.length - 1, Math.trunc(action.toIndex)));
          if (to === from) return { changed: false };
          const order = [...queue];
          const [moved] = order.splice(from, 1);
          order.splice(to, 0, moved!);
          // Positions rewritten only for tracks that change place
          const base = current ? current.position : 0;
          for (let i = 0; i < order.length; i++) {
            const wanted = base + i + 1;
            if (order[i]!.position !== wanted) {
              await tx
                .update(schema.channelMusicTracks)
                .set({ position: wanted })
                .where(eq(schema.channelMusicTracks.id, order[i]!.id));
            }
          }
          log = { action: 'MOVE', title: moved!.title, detail: String(to + 2) };
          break;
        }
        case 'play_now': {
          const track = queue.find((t) => t.id === action.trackId);
          if (!track)
            return { changed: false, message: 'Ce morceau n’est déjà plus dans la file.' };
          if (current)
            await tx
              .delete(schema.channelMusicTracks)
              .where(eq(schema.channelMusicTracks.id, current.id));
          Object.assign(next, startTrack(track, true));
          log = { action: 'PLAY_NOW', title: track.title };
          break;
        }
        case 'skip': {
          // The targeted track is no longer playing: someone already skipped, nothing to do
          if (!current || current.id !== action.trackId) return { changed: false };
          await advance(wantsPlay);
          log = { action: 'SKIP', title: current.title };
          break;
        }
        case 'play': {
          if (!current) return { changed: false, message: 'La file est vide.' };
          if (state.playing) return { changed: false };
          Object.assign(next, {
            playing: listening,
            autoPaused: !listening,
            startedAt: new Date(now - state.pausedPositionMs),
          });
          log = { action: 'PLAY', title: current.title };
          break;
        }
        case 'pause': {
          if (!current || (!state.playing && !state.autoPaused)) return { changed: false };
          Object.assign(next, {
            playing: false,
            autoPaused: false,
            pausedPositionMs: positionOf(state, now),
            startedAt: null,
          });
          log = { action: 'PAUSE', title: current.title };
          break;
        }
        case 'seek': {
          if (!current || current.id !== action.trackId) return { changed: false };
          const limit = (current.durationSec ?? MAX_DURATION_SEC) * 1000;
          const pos = Math.max(0, Math.min(limit, Math.trunc(action.positionMs)));
          Object.assign(
            next,
            state.playing ? { startedAt: new Date(now - pos) } : { pausedPositionMs: pos },
          );
          log = { action: 'SEEK', title: current.title, detail: fmt(pos) };
          break;
        }
        case 'ended': {
          if (!current || current.id !== action.trackId) return { changed: false };
          // A player that is out of sync must not cut the track for the others: check the position
          if (current.durationSec) {
            const remaining = current.durationSec * 1000 - positionOf(state, now);
            if (remaining > (action.fromTimer ? 1_000 : 10_000)) return { changed: false };
          } else if (positionOf(state, now) < 5_000) {
            return { changed: false };
          }
          await advance(wantsPlay);
          break;
        }
        case 'unavailable': {
          if (!current || current.id !== action.trackId) return { changed: false };
          await advance(wantsPlay);
          log = { action: 'UNAVAILABLE', title: current.title, system: true };
          break;
        }
        case 'duration': {
          const track = tracks.find((t) => t.id === action.trackId);
          const d = Math.round(action.durationSec);
          if (
            !track ||
            !Number.isFinite(d) ||
            d < 1 ||
            d > MAX_DURATION_SEC ||
            track.durationSec === d
          )
            return { changed: false };
          await tx
            .update(schema.channelMusicTracks)
            .set({ durationSec: d })
            .where(eq(schema.channelMusicTracks.id, track.id));
          break;
        }
        case 'auto_pause': {
          if (!state.playing) return { changed: false };
          Object.assign(next, {
            playing: false,
            autoPaused: true,
            pausedPositionMs: positionOf(state, now),
            startedAt: null,
          });
          break;
        }
        case 'auto_resume': {
          if (!state.autoPaused || !current || !listening) return { changed: false };
          Object.assign(next, {
            playing: true,
            autoPaused: false,
            startedAt: new Date(now - state.pausedPositionMs),
          });
          break;
        }
      }

      await tx
        .update(schema.channelMusicState)
        .set({ ...next, version: state.version + 1, updatedAt: new Date(now) })
        .where(eq(schema.channelMusicState.channelId, channelId));

      if (log) {
        await tx.insert(schema.channelMusicLog).values({
          channelId,
          actorId: log.system ? null : actorId,
          action: log.action,
          trackTitle: log.title?.slice(0, 200) ?? null,
          detail: log.detail ?? null,
        });
        await this.trimLog(tx, channelId);
      }
      return { changed: true, message };
    });
  }

  /** Turns a channel's music on or off: playback stops, the queue is kept. */
  static async setEnabled(
    tx: Tx,
    channelId: string,
    actorId: string,
    enabled: boolean,
  ): Promise<void> {
    await tx
      .update(schema.channels)
      .set({ musicEnabled: enabled })
      .where(eq(schema.channels.id, channelId));
    await tx.insert(schema.channelMusicState).values({ channelId }).onConflictDoNothing();
    const [state] = await tx
      .select()
      .from(schema.channelMusicState)
      .where(eq(schema.channelMusicState.channelId, channelId))
      .for('update');
    if (state) {
      const now = Date.now();
      await tx
        .update(schema.channelMusicState)
        .set({
          playing: false,
          autoPaused: false,
          startedAt: null,
          pausedPositionMs: positionOf(state, now),
          version: state.version + 1,
          updatedAt: new Date(now),
        })
        .where(eq(schema.channelMusicState.channelId, channelId));
    }
    await tx
      .insert(schema.channelMusicLog)
      .values({ channelId, actorId, action: enabled ? 'ENABLED' : 'DISABLED' });
    await this.trimLog(tx, channelId);
  }

  private static async trimLog(tx: Tx, channelId: string) {
    const keep = tx
      .select({ id: schema.channelMusicLog.id })
      .from(schema.channelMusicLog)
      .where(eq(schema.channelMusicLog.channelId, channelId))
      .orderBy(desc(schema.channelMusicLog.createdAt))
      .limit(LOG_KEEP);
    await tx
      .delete(schema.channelMusicLog)
      .where(
        and(
          eq(schema.channelMusicLog.channelId, channelId),
          notInArray(schema.channelMusicLog.id, keep),
        ),
      );
  }

  /** Full state to send to clients. */
  static async snapshot(
    channel: MusicChannel,
    listeners: { id: string; username: string }[],
  ): Promise<MusicState> {
    const [state] = await db
      .select()
      .from(schema.channelMusicState)
      .where(eq(schema.channelMusicState.channelId, channel.id));
    const rows = await db
      .select({
        id: schema.channelMusicTracks.id,
        videoId: schema.channelMusicTracks.videoId,
        title: schema.channelMusicTracks.title,
        author: schema.channelMusicTracks.author,
        durationSec: schema.channelMusicTracks.durationSec,
        addedById: schema.users.id,
        addedByName: schema.users.username,
        addedByDeleted: schema.users.deletedAt,
      })
      .from(schema.channelMusicTracks)
      .leftJoin(schema.users, eq(schema.users.id, schema.channelMusicTracks.addedBy))
      .where(eq(schema.channelMusicTracks.channelId, channel.id))
      .orderBy(asc(schema.channelMusicTracks.position));
    const logRows = await db
      .select({
        id: schema.channelMusicLog.id,
        at: schema.channelMusicLog.createdAt,
        action: schema.channelMusicLog.action,
        title: schema.channelMusicLog.trackTitle,
        detail: schema.channelMusicLog.detail,
        actorId: schema.users.id,
        actorName: schema.users.username,
        actorDeleted: schema.users.deletedAt,
      })
      .from(schema.channelMusicLog)
      .leftJoin(schema.users, eq(schema.users.id, schema.channelMusicLog.actorId))
      .where(eq(schema.channelMusicLog.channelId, channel.id))
      .orderBy(desc(schema.channelMusicLog.createdAt))
      .limit(LOG_SENT);

    const toTrack = (r: (typeof rows)[number]): MusicTrack => ({
      id: r.id,
      videoId: r.videoId,
      title: r.title,
      author: r.author,
      durationSec: r.durationSec,
      // Deleted account (row kept but anonymized): nobody is shown any more
      addedBy:
        r.addedById && r.addedByName && !r.addedByDeleted
          ? { id: r.addedById, username: r.addedByName }
          : null,
    });
    const now = Date.now();
    const currentRow = state?.currentTrackId
      ? rows.find((r) => r.id === state.currentTrackId)
      : undefined;
    return {
      channelId: channel.id,
      serverId: channel.serverId,
      enabled: channel.type === 'TEXT' && channel.musicEnabled,
      version: state?.version ?? 0,
      current: currentRow ? toTrack(currentRow) : null,
      playing: Boolean(state?.playing && currentRow),
      autoPaused: Boolean(state?.autoPaused && currentRow),
      positionMs: state && currentRow ? positionOf(state, now) : 0,
      serverTime: now,
      queue: rows.filter((r) => r.id !== state?.currentTrackId).map(toTrack),
      listeners,
      log: logRows.map((l): MusicLogEntry => ({
        id: l.id,
        at: l.at.toISOString(),
        actor:
          l.actorId && l.actorName && !l.actorDeleted
            ? { id: l.actorId, username: l.actorName }
            : null,
        action: l.action as MusicLogAction,
        title: l.title,
        detail: l.detail,
      })),
    };
  }

  /** Time left in the current track (ms) if it is playing and its duration is known. */
  static async remainingMs(channelId: string): Promise<{ trackId: string; ms: number } | null> {
    const [row] = await db
      .select({
        playing: schema.channelMusicState.playing,
        startedAt: schema.channelMusicState.startedAt,
        pausedPositionMs: schema.channelMusicState.pausedPositionMs,
        trackId: schema.channelMusicTracks.id,
        durationSec: schema.channelMusicTracks.durationSec,
      })
      .from(schema.channelMusicState)
      .innerJoin(
        schema.channelMusicTracks,
        eq(schema.channelMusicTracks.id, schema.channelMusicState.currentTrackId),
      )
      .where(eq(schema.channelMusicState.channelId, channelId));
    if (!row || !row.playing || !row.durationSec) return null;
    return { trackId: row.trackId, ms: row.durationSec * 1000 - positionOf(row, Date.now()) };
  }

  /**
   * When the API starts, nobody is connected any more: ongoing playback is automatically paused
   * at its current position, and resumes when the first listener comes back.
   */
  static async pauseAllOnStartup(): Promise<number> {
    const rows = await db
      .update(schema.channelMusicState)
      .set({
        playing: false,
        autoPaused: true,
        pausedPositionMs: sql`GREATEST(0, LEAST(2147483647, FLOOR(EXTRACT(EPOCH FROM (now() - ${schema.channelMusicState.startedAt})) * 1000)))::int`,
        startedAt: null,
        version: sql`${schema.channelMusicState.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.channelMusicState.playing, true))
      .returning({ channelId: schema.channelMusicState.channelId });
    return rows.length;
  }

  /** A server's channels with a track playing (without the listener count, added by the caller). */
  static async serverActivity(serverId: string): Promise<Omit<MusicActivity, 'listenerCount'>[]> {
    const rows = await db
      .select({ channelId: schema.channels.id, playing: schema.channelMusicState.playing })
      .from(schema.channelMusicState)
      .innerJoin(schema.channels, eq(schema.channels.id, schema.channelMusicState.channelId))
      .where(
        and(
          eq(schema.channels.serverId, serverId),
          eq(schema.channels.musicEnabled, true),
          isNotNull(schema.channelMusicState.currentTrackId),
        ),
      );
    return rows.map((r) => ({
      channelId: r.channelId,
      serverId,
      hasTrack: true,
      playing: r.playing,
    }));
  }
}
