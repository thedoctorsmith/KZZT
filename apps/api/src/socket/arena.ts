import type { Server, Socket } from 'socket.io';
import {
  ARENA_PERK_IDS,
  publicArenaMatch,
  type ArenaAck,
  type ArenaMatchAction,
  type ArenaMatchFormat,
  type ArenaPerkId,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@kzzt/shared';
import type { TokenPayload } from '../services/auth.service.js';
import { ArenaMatchService, type ArenaUpdate } from '../services/arena.service.js';
import { notifyChannelActivity } from './index.js';
import { publicMessage, UserError } from '../config/publicError.js';

/**
 * Realtime arena: challenges started in text channels.
 * Updates go to `channel:<channel>` (people viewing the channel), like polls.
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

interface ArenaDeps {
  resolveUser: (socket: Sock) => TokenPayload | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS: ArenaMatchAction[] = [
  'join',
  'leave',
  'cancel',
  'launch',
  'pick',
  'rematch',
  'rematch_decline',
];
const FORMATS: ArenaMatchFormat[] = ['duel', 'melee', 'tournament'];

// Anti-flood: 10 actions per 5 s window per player
const hits = new Map<string, { count: number; resetAt: number }>();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (now > v.resetAt) hits.delete(k);
}, 60_000).unref();
function allowed(userId: string) {
  const now = Date.now();
  const e = hits.get(userId);
  if (!e || now > e.resetAt) {
    hits.set(userId, { count: 1, resetAt: now + 5_000 });
    return true;
  }
  if (e.count >= 10) return false;
  e.count++;
  return true;
}

const errorText = (err: unknown) =>
  publicMessage(err, 'Action impossible pour le moment, réessayez.');

export function setupArena(io: IO, deps: ArenaDeps) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const broadcast = (u: ArenaUpdate) =>
    io
      .to(`channel:${u.channelId}`)
      .emit('message:arena_update', { ...u, arena: publicArenaMatch(u.arena) });

  /** Fight started when the perk pick time is over. */
  const scheduleResolve = (messageId: string, deadline: number) => {
    clearTimeout(timers.get(messageId));
    const t = setTimeout(
      async () => {
        timers.delete(messageId);
        try {
          const u = await ArenaMatchService.resolveIfDue(messageId);
          if (u) broadcast(u);
        } catch (err) {
          console.error('❌ Arène : résolution du combat', err);
        }
      },
      Math.max(0, deadline - Date.now()) + 300,
    );
    timers.set(messageId, t);
  };

  // Server restarted during a perk pick: resume the pending challenges
  ArenaMatchService.pendingPicks()
    .then((list) => list.forEach((p) => scheduleResolve(p.messageId, p.deadline)))
    .catch((err) => console.error('❌ Arène : reprise des défis en attente', err));

  return {
    register(socket: Sock) {
      socket.on('arena:create', async (data, ack?: ArenaAck) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        const user = deps.resolveUser(socket);
        if (!user) return reply({ ok: false, error: 'Vous devez être connecté.' });
        if (!data || typeof data.channelId !== 'string' || !UUID.test(data.channelId))
          return reply({ ok: false, error: 'Salon invalide.' });
        if (!allowed(user.sub))
          return reply({ ok: false, error: 'Doucement ! Réessayez dans quelques secondes.' });
        try {
          const message = await ArenaMatchService.create(user.sub, data.channelId);
          io.to(`channel:${data.channelId}`).emit('message:new', message);
          void notifyChannelActivity(message);
          reply({ ok: true });
        } catch (err) {
          if (!(err instanceof UserError)) console.error('❌ Arène : création du défi', err);
          reply({ ok: false, error: errorText(err) });
        }
      });

      socket.on('arena:action', async (data, ack?: ArenaAck) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        const user = deps.resolveUser(socket);
        if (!user) return reply({ ok: false, error: 'Vous devez être connecté.' });
        if (
          !data ||
          typeof data.messageId !== 'string' ||
          !UUID.test(data.messageId) ||
          !ACTIONS.includes(data.action)
        ) {
          return reply({ ok: false, error: 'Action invalide.' });
        }
        const format = FORMATS.includes(data.format as ArenaMatchFormat) ? data.format : undefined;
        const perk = (ARENA_PERK_IDS as readonly string[]).includes(data.perk as string)
          ? (data.perk as ArenaPerkId)
          : undefined;
        if (!allowed(user.sub))
          return reply({ ok: false, error: 'Doucement ! Réessayez dans quelques secondes.' });
        try {
          const u = await ArenaMatchService.act(user.sub, data.messageId, data.action, {
            format,
            perk,
          });
          broadcast(u);
          if (u.arena.status === 'picking' && u.arena.pickDeadline) {
            scheduleResolve(u.messageId, new Date(u.arena.pickDeadline).getTime());
          } else if (u.arena.status === 'done') {
            clearTimeout(timers.get(u.messageId));
            timers.delete(u.messageId);
          }
          reply({ ok: true });
        } catch (err) {
          if (!(err instanceof UserError)) console.error('❌ Arène : action', err);
          reply({ ok: false, error: errorText(err) });
        }
      });
    },
  };
}
