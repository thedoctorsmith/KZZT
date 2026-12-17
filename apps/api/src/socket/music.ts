import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, MusicAck, ServerToClientEvents } from '@kzzt/shared';
import type { TokenPayload } from '../services/auth.service.js';
import { MusicService, type MusicAction, type MusicChannel } from '../services/music.service.js';
import { extractYouTubeId, fetchYouTubeMeta } from '../services/youtube.js';
import { publicMessage, UserError } from '../config/publicError.js';

/**
 * Realtime shared music.
 *
 * Rooms: `music:<channel>` = listeners (player open); `channel:<channel>` = people viewing the
 * channel; `server:<server>` = the whole server, which only gets a light summary (icon).
 * A socket listens to only one channel at a time.
 */

type IO = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  { user?: TokenPayload }
>;
type Sock = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  { user?: TokenPayload }
>;

interface MusicDeps {
  resolveUser: (socket: Sock) => TokenPayload | null;
  isServerMember: (userId: string, serverId: string) => Promise<boolean>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTO_PAUSE_GRACE_MS = 5_000; // page reload, brief network drop
const END_GRACE_MS = 1_500;

const room = (channelId: string) => `music:${channelId}`;

// Anti-flood: member actions and player reports, counted separately
function makeLimiter(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (now > v.resetAt) hits.delete(k);
  }, 60_000).unref();
  return (key: string) => {
    const now = Date.now();
    const e = hits.get(key);
    if (!e || now > e.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (e.count >= max) return false;
    e.count++;
    return true;
  };
}
const actionLimit = makeLimiter(8, 4_000);
const reportLimit = makeLimiter(20, 10_000);

let impl: {
  channelChanged: (channelId: string) => Promise<void>;
  channelDeleted: (channelId: string, serverId: string) => void;
  evicted: (userId: string, channelIds: string[]) => void;
} | null = null;

/** After a channel edit (music turned on or off, type changed). */
export function notifyMusicChannelChanged(channelId: string): void {
  impl
    ?.channelChanged(channelId)
    .catch((err) => console.error('❌ Musique : mise à jour du salon', err));
}
/** After a channel is deleted. */
export function notifyMusicChannelDeleted(channelId: string, serverId: string): void {
  impl?.channelDeleted(channelId, serverId);
}
/** After a member is kicked (the rooms have already been left). */
export function notifyMusicEviction(userId: string, channelIds: string[]): void {
  impl?.evicted(userId, channelIds);
}

export function setupMusic(io: IO, deps: MusicDeps) {
  const listeningOf = new Map<string, string>(); // socketId -> channel being listened to
  const endTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const pauseTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const listenersOf = async (channelId: string) => {
    const sockets = await io.in(room(channelId)).fetchSockets();
    const users = new Map<string, string>();
    for (const s of sockets) if (s.data.user) users.set(s.data.user.sub, s.data.user.username);
    return [...users].map(([id, username]) => ({ id, username }));
  };

  const scheduleEnd = async (channelId: string) => {
    clearTimeout(endTimers.get(channelId));
    endTimers.delete(channelId);
    const r = await MusicService.remainingMs(channelId);
    if (!r) return;
    endTimers.set(
      channelId,
      setTimeout(
        () => {
          endTimers.delete(channelId);
          run(channelId, null, { type: 'ended', trackId: r.trackId, fromTimer: true }).catch(
            () => {},
          );
        },
        Math.max(0, r.ms) + END_GRACE_MS,
      ),
    );
  };

  /** Sends the fresh state and resets the end-of-track timer. */
  const broadcast = async (channel: MusicChannel) => {
    const listeners = await listenersOf(channel.id);
    const state = await MusicService.snapshot(channel, listeners);
    io.to([`channel:${channel.id}`, room(channel.id)]).emit('music:state', state);
    io.to(`server:${channel.serverId}`).emit('music:activity', {
      channelId: channel.id,
      serverId: channel.serverId,
      hasTrack: Boolean(state.current),
      playing: state.playing,
      listenerCount: listeners.length,
    });
    await scheduleEnd(channel.id);
  };

  const run = async (channelId: string, actorId: string | null, action: MusicAction) => {
    const channel = await MusicService.getChannel(channelId);
    if (!channel) throw new UserError('Salon introuvable.');
    const listeners = await listenersOf(channelId);
    const res = await MusicService.apply(channelId, actorId, action, listeners.length);
    if (res.changed) await broadcast(channel);
    return res;
  };

  // Nobody is listening any more: automatic pause after a short delay (page reload)
  const checkListeners = (channelId: string) => {
    clearTimeout(pauseTimers.get(channelId));
    pauseTimers.set(
      channelId,
      setTimeout(async () => {
        pauseTimers.delete(channelId);
        try {
          const channel = await MusicService.getChannel(channelId);
          if (!channel) return;
          if ((await listenersOf(channelId)).length === 0) {
            const res = await MusicService.apply(channelId, null, { type: 'auto_pause' }, 0);
            if (res.changed) {
              await broadcast(channel);
              return;
            }
          }
          await broadcast(channel); // the listener list changed
        } catch (err) {
          console.error('❌ Musique : vérification des auditeurs', err);
        }
      }, AUTO_PAUSE_GRACE_MS),
    );
  };

  const stopListening = (socket: { id: string; leave: (r: string) => unknown }, notify = true) => {
    const channelId = listeningOf.get(socket.id);
    if (!channelId) return;
    listeningOf.delete(socket.id);
    socket.leave(room(channelId));
    if (notify) checkListeners(channelId);
  };

  /** Music channel this member can access, otherwise a displayable error. */
  const access = async (
    user: TokenPayload,
    channelId: unknown,
    needEnabled = true,
  ): Promise<MusicChannel> => {
    if (typeof channelId !== 'string' || !UUID.test(channelId))
      throw new UserError('Salon invalide.');
    const channel = await MusicService.getChannel(channelId);
    if (!channel || !(await deps.isServerMember(user.sub, channel.serverId)))
      throw new UserError('Salon inaccessible.');
    if (needEnabled && (channel.type !== 'TEXT' || !channel.musicEnabled)) {
      throw new UserError('La musique est désactivée dans ce salon.');
    }
    return channel;
  };

  const reply = (
    ack: MusicAck | undefined,
    res: { ok: true; message?: string } | { ok: false; error: string },
  ) => {
    if (typeof ack === 'function') ack(res);
  };
  const fail = (ack: MusicAck | undefined, err: unknown) => {
    if (!(err instanceof UserError)) console.error('❌ Musique :', err);
    reply(ack, {
      ok: false,
      error: publicMessage(err, 'Action impossible pour le moment.'),
    });
  };

  /** A member's action: access check, anti-flood, apply, reply to the author. */
  const memberAction = (
    socket: Sock,
    channelId: unknown,
    ack: MusicAck | undefined,
    build: () => MusicAction | Promise<MusicAction>,
  ) => {
    (async () => {
      const user = deps.resolveUser(socket);
      if (!user) throw new UserError('Session expirée.');
      if (!actionLimit(user.sub)) throw new UserError('Doucement ! Trop d’actions d’affilée.');
      const channel = await access(user, channelId);
      const res = await run(channel.id, user.sub, await build());
      reply(ack, { ok: true, message: res.message });
    })().catch((err) => fail(ack, err));
  };

  impl = {
    channelChanged: async (channelId) => {
      const channel = await MusicService.getChannel(channelId);
      if (!channel) return;
      if (channel.type !== 'TEXT' || !channel.musicEnabled) {
        io.to(room(channelId)).emit('music:listen_stopped', { channelId, reason: 'disabled' });
        io.in(room(channelId)).socketsLeave(room(channelId));
        for (const [sid, cid] of listeningOf) if (cid === channelId) listeningOf.delete(sid);
      }
      await broadcast(channel);
    },
    channelDeleted: (channelId, serverId) => {
      clearTimeout(endTimers.get(channelId));
      clearTimeout(pauseTimers.get(channelId));
      endTimers.delete(channelId);
      pauseTimers.delete(channelId);
      io.to(room(channelId)).emit('music:listen_stopped', { channelId, reason: 'deleted' });
      io.in(room(channelId)).socketsLeave(room(channelId));
      for (const [sid, cid] of listeningOf) if (cid === channelId) listeningOf.delete(sid);
      io.to(`server:${serverId}`).emit('music:activity', {
        channelId,
        serverId,
        hasTrack: false,
        playing: false,
        listenerCount: 0,
      });
    },
    evicted: (userId, channelIds) => {
      const ids = new Set(channelIds);
      for (const [sid, cid] of listeningOf) {
        if (!ids.has(cid)) continue;
        const s = io.sockets.sockets.get(sid);
        if (s?.data.user?.sub !== userId) continue;
        s.emit('music:listen_stopped', { channelId: cid, reason: 'removed' });
        stopListening(s);
      }
    },
  };

  return {
    register(socket: Sock) {
      socket.on('music:get', ({ channelId }, ack) => {
        if (typeof ack !== 'function') return;
        (async () => {
          const user = deps.resolveUser(socket);
          if (!user) throw new UserError('Session expirée.');
          const channel = await access(user, channelId, false);
          ack(await MusicService.snapshot(channel, await listenersOf(channel.id)));
        })().catch((err) => fail(ack as MusicAck, err));
      });

      socket.on('music:server_activity', ({ serverId }, ack) => {
        if (typeof ack !== 'function') return;
        (async () => {
          const user = deps.resolveUser(socket);
          if (
            !user ||
            typeof serverId !== 'string' ||
            !UUID.test(serverId) ||
            !(await deps.isServerMember(user.sub, serverId))
          ) {
            ack([]);
            return;
          }
          const rows = await MusicService.serverActivity(serverId);
          ack(
            await Promise.all(
              rows.map(async (r) => ({
                ...r,
                listenerCount: (await listenersOf(r.channelId)).length,
              })),
            ),
          );
        })().catch(() => ack([]));
      });

      socket.on('music:listen', ({ channelId }, ack) => {
        (async () => {
          const user = deps.resolveUser(socket);
          if (!user) throw new UserError('Session expirée.');
          const channel = await access(user, channelId);
          if (listeningOf.get(socket.id) !== channel.id) {
            stopListening(socket); // one listening session at a time
            listeningOf.set(socket.id, channel.id);
            await socket.join(room(channel.id));
          }
          clearTimeout(pauseTimers.get(channel.id));
          pauseTimers.delete(channel.id);
          const listeners = await listenersOf(channel.id);
          await MusicService.apply(channel.id, null, { type: 'auto_resume' }, listeners.length);
          await broadcast(channel);
          reply(ack, { ok: true });
        })().catch((err) => fail(ack, err));
      });

      socket.on('music:unlisten', () => stopListening(socket));

      socket.on('music:add', ({ channelId, url }, ack) =>
        memberAction(socket, channelId, ack, async () => {
          if (typeof url !== 'string' || url.length > 2048) throw new UserError('Lien invalide.');
          const raw = url.trim();
          const videoId = extractYouTubeId(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
          if (!videoId)
            throw new UserError(
              'Lien non reconnu : seuls les liens de vidéos YouTube sont acceptés.',
            );
          const meta = await fetchYouTubeMeta(videoId);
          if (meta.status === 'embed_disabled') {
            throw new UserError(
              'Son auteur interdit la lecture de cette vidéo hors de YouTube. Essayez une autre version du titre.',
            );
          }
          if (meta.status === 'unavailable') throw new UserError('Vidéo introuvable ou privée.');
          return meta.status === 'ok'
            ? { type: 'add', videoId, title: meta.title, author: meta.author }
            : { type: 'add', videoId, title: 'Vidéo YouTube', author: null };
        }),
      );

      const trackOf = (trackId: unknown) => {
        if (typeof trackId !== 'string' || !UUID.test(trackId))
          throw new UserError('Morceau invalide.');
        return trackId;
      };
      socket.on('music:remove', ({ channelId, trackId }, ack) =>
        memberAction(socket, channelId, ack, () => ({ type: 'remove', trackId: trackOf(trackId) })),
      );
      socket.on('music:move', ({ channelId, trackId, toIndex }, ack) =>
        memberAction(socket, channelId, ack, () => {
          if (typeof toIndex !== 'number' || !Number.isFinite(toIndex))
            throw new UserError('Position invalide.');
          return { type: 'move', trackId: trackOf(trackId), toIndex };
        }),
      );
      socket.on('music:play_now', ({ channelId, trackId }, ack) =>
        memberAction(socket, channelId, ack, () => ({
          type: 'play_now',
          trackId: trackOf(trackId),
        })),
      );
      socket.on('music:skip', ({ channelId, trackId }, ack) =>
        memberAction(socket, channelId, ack, () => ({ type: 'skip', trackId: trackOf(trackId) })),
      );
      socket.on('music:play', ({ channelId }, ack) =>
        memberAction(socket, channelId, ack, () => ({ type: 'play' })),
      );
      socket.on('music:pause', ({ channelId }, ack) =>
        memberAction(socket, channelId, ack, () => ({ type: 'pause' })),
      );
      socket.on('music:seek', ({ channelId, trackId, positionMs }, ack) =>
        memberAction(socket, channelId, ack, () => {
          if (typeof positionMs !== 'number' || !Number.isFinite(positionMs))
            throw new UserError('Position invalide.');
          return { type: 'seek', trackId: trackOf(trackId), positionMs };
        }),
      );

      // Player reports: only from a socket listening to this channel
      socket.on('music:report', ({ channelId, trackId, event, durationSec }) => {
        if (typeof channelId !== 'string' || listeningOf.get(socket.id) !== channelId) return;
        if (!reportLimit(socket.id)) return;
        if (typeof trackId !== 'string' || !UUID.test(trackId)) return;
        let action: MusicAction | null = null;
        if (event === 'ended') action = { type: 'ended', trackId };
        else if (event === 'unavailable') action = { type: 'unavailable', trackId };
        else if (event === 'duration' && typeof durationSec === 'number')
          action = { type: 'duration', trackId, durationSec };
        if (action) run(channelId, null, action).catch((err) => fail(undefined, err));
      });
    },

    /** Socket closed or account switch. */
    release(socket: { id: string; leave: (r: string) => unknown }) {
      stopListening(socket);
    },
  };
}
