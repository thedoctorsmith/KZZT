import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents, ChatMessage } from '@kzzt/shared';
import { AuthService } from '../services/auth.service.js';
import { FriendService } from '../services/friend.service.js';
import { db, schema } from '../db/index.js';
import { eq, sql } from 'drizzle-orm';
import { ALLOWED_ORIGINS } from '../config/origins.js';
import { setupMusic, notifyMusicEviction } from './music.js';
import { setupArena } from './arena.js';
import { getNowPlaying, startSteamPresence } from './steam.js';
import {
  isServerMember,
  getChannelServerIdIfMember,
  resolveUser,
  EVENT_BURST,
  EVENT_RATE_PER_SEC,
  EVENT_DROP_LIMIT,
  MAX_SOCKETS_PER_USER,
  TYPING_RELAY_MS,
  type SocketData,
} from './context.js';
import { registerChannelMessageHandlers } from './messages.js';
import { registerDmHandlers } from './dm.js';
import { setupVoice } from './voice.js';
import { pickLocale, runWithLocale, translatePayload } from '../i18n/index.js';

let ioInstance: Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
> | null = null;

// Removes a user kicked from a server from its realtime rooms and voice (set in setupSocketIO)
let evictFromServerImpl: ((userId: string, serverId: string, channelIds: string[]) => void) | null =
  null;
export function evictUserFromServer(userId: string, serverId: string, channelIds: string[]): void {
  evictFromServerImpl?.(userId, serverId, channelIds);
}

// Name and avatar of a voice participant after a profile change (set in setupSocketIO)
let updateVoiceProfileImpl:
  ((userId: string, username: string, avatarUrl: string | null) => void) | null = null;
export function updateVoiceParticipantProfile(
  userId: string,
  username: string,
  avatarUrl: string | null,
): void {
  updateVoiceProfileImpl?.(userId, username, avatarUrl);
}

/** Content-free "new message" signal to every server member (unread channels). */
export async function notifyChannelActivity(message: ChatMessage): Promise<void> {
  if (!ioInstance) return;
  try {
    const members = await db
      .select({ userId: schema.serverMembers.userId })
      .from(schema.serverMembers)
      .where(eq(schema.serverMembers.serverId, message.serverId));
    if (!members.length) return;
    ioInstance.to(members.map((m) => `user:${m.userId}`)).emit('channel:activity', {
      serverId: message.serverId,
      channelId: message.channelId,
      authorId: message.authorId,
      mentions: message.mentions ?? [],
    });
  } catch (err) {
    console.error('❌ Signal de nouveau message :', err);
  }
}

export function getIO(): Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
> | null {
  return ioInstance;
}

// Global in-memory presence registry
const userSockets = new Map<string, Set<string>>(); // userId -> Set<socketId>
const socketToUser = new Map<string, string>(); // socketId -> userId
const userCustomStatus = new Map<string, 'ONLINE' | 'IDLE' | 'DND' | 'OFFLINE'>(); // userId -> status
const userLatency = new Map<string, number>(); // userId -> last announced latency (ms)
const LATENCY_REPORT_MS = 30_000;

export function getUserPresence(userId: string): 'ONLINE' | 'IDLE' | 'DND' | 'OFFLINE' {
  const sockets = userSockets.get(userId);
  if (!sockets || sockets.size === 0) {
    return 'OFFLINE';
  }
  return userCustomStatus.get(userId) || 'ONLINE';
}

/** Diagnostics (development): sockets registered per user and rooms actually in use. */
export function getPresenceDiagnostics() {
  const io = ioInstance;
  return [...userSockets.entries()].map(([userId, socketIds]) => ({
    userId,
    sockets: [...socketIds].map((id) => {
      const live = io?.sockets.sockets.get(id);
      return {
        id,
        connected: Boolean(live?.connected),
        identity: live?.data.user?.username ?? null,
        rooms: live ? [...live.rooms].filter((r) => r !== id) : [],
      };
    }),
  }));
}

export function getOnlineUserIds(): string[] {
  return [...userSockets.keys()];
}

export function getAllPresences(): Record<string, 'ONLINE' | 'IDLE' | 'DND' | 'OFFLINE'> {
  const presences: Record<string, 'ONLINE' | 'IDLE' | 'DND' | 'OFFLINE'> = {};
  for (const [userId, sockets] of userSockets.entries()) {
    if (sockets && sockets.size > 0) {
      presences[userId] = userCustomStatus.get(userId) || 'ONLINE';
    }
  }
  return presences;
}

/**
 * Accounts that already know this user: members of a shared server, friends and friend requests,
 * DM partners, and the user themselves (their other windows). Only they receive their presence and profile.
 */
export async function getContactIds(userId: string): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`
    SELECT m2.user_id AS id FROM server_members m1 JOIN server_members m2 ON m2.server_id = m1.server_id WHERE m1.user_id = ${userId}
    UNION SELECT CASE WHEN requester_id = ${userId} THEN addressee_id ELSE requester_id END FROM friendships
      WHERE requester_id = ${userId} OR addressee_id = ${userId}
    UNION SELECT recipient_id FROM direct_messages WHERE sender_id = ${userId}
    UNION SELECT sender_id FROM direct_messages WHERE recipient_id = ${userId}
    UNION SELECT ${userId}::uuid
  `);
  return (rows as unknown as { id: string }[]).map((r) => r.id);
}

/** Broadcasts to the user's contacts (instead of everyone connected). Never throws. */
export async function emitToContacts<
  E extends
    | 'presence:update'
    | 'user:updated'
    | 'user:cosmetics'
    | 'user:deleted'
    | 'steam:playing'
    | 'presence:latency',
>(
  userId: string,
  event: E,
  data: Parameters<ServerToClientEvents[E]>[0],
  contactIds?: string[],
): Promise<void> {
  if (!ioInstance) return;
  try {
    const ids = contactIds ?? (await getContactIds(userId));
    (ioInstance.to(ids.map((id) => `user:${id}`)).emit as (ev: string, d: unknown) => boolean)(
      event,
      data,
    );
  } catch (err) {
    console.warn(`Annonce ${event} impossible :`, err);
  }
}

export function setupSocketIO(httpServer: HttpServer) {
  const allowedOrigins = ALLOWED_ORIGINS;

  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(httpServer, {
    cors: {
      origin: (origin, cb) => {
        if (
          !origin ||
          allowedOrigins.has(origin) ||
          origin.startsWith('tauri://') ||
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:') ||
          // Local network (testing from another device in development)
          /^https?:\/\/(?:192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[0-1])\.\d+\.\d+)(?::\d+)?$/.test(
            origin,
          )
        ) {
          cb(null, true);
          return;
        }
        cb(new Error('CORS Socket.IO non autorisé'), false);
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 25000,
    // Largest legitimate payload: 3,000 characters + 50,000 of code (~160 KB). Beyond that, the connection is dropped.
    maxHttpBufferSize: 256 * 1024,
  });

  ioInstance = io;

  // Shared music in text channels (socket/music.ts)
  const music = setupMusic(io, { resolveUser: (s) => resolveUser(s), isServerMember });
  // Arena: challenges in text channels (socket/arena.ts)
  const arena = setupArena(io, { resolveUser: (s) => resolveUser(s) });
  // Steam: current game of connected players (socket/steam.ts)
  startSteamPresence();

  // Voice channels and private calls (socket/voice.ts)
  const voice = setupVoice(io, { isOnline: (userId) => !!userSockets.get(userId)?.size });

  updateVoiceProfileImpl = voice.updateProfile;

  evictFromServerImpl = (userId, serverId, channelIds) => {
    notifyMusicEviction(userId, channelIds);
    io.in(`user:${userId}`).socketsLeave([
      `server:${serverId}`,
      ...channelIds.map((id) => `channel:${id}`),
      ...channelIds.map((id) => `voice:${id}`),
    ]);
    voice.evictFromServer(userId, serverId);
  };

  const registerUserSocket = (
    socket: Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>,
    userId: string,
    username: string,
    initialStatus?: 'ONLINE' | 'IDLE' | 'DND' | 'OFFLINE',
  ) => {
    socketToUser.set(socket.id, userId);
    let sockets = userSockets.get(userId);
    if (!sockets) {
      sockets = new Set();
      userSockets.set(userId, sockets);
    }
    sockets.add(socket.id);
    // Too many connections for one account: the oldest is closed (forgotten tabs, reconnections)
    if (sockets.size > MAX_SOCKETS_PER_USER) {
      const oldest = sockets.values().next().value;
      if (oldest && oldest !== socket.id) io.sockets.sockets.get(oldest)?.disconnect(true);
    }

    if (initialStatus && ['ONLINE', 'IDLE', 'DND', 'OFFLINE'].includes(initialStatus)) {
      userCustomStatus.set(userId, initialStatus);
    } else if (!userCustomStatus.has(userId)) {
      userCustomStatus.set(userId, 'ONLINE');
    }

    const effectiveStatus = getUserPresence(userId);
    console.log(
      `🔌 Utilisateur [${username}] (${userId}) connecté (sockets: ${sockets.size}, statut: ${effectiveStatus})`,
    );

    // Send this socket its contacts' presence, then announce its own presence to its contacts
    void getContactIds(userId)
      .then((contactIds) => {
        const all = getAllPresences();
        const presences: typeof all = {};
        for (const id of contactIds) if (all[id]) presences[id] = all[id];
        socket.emit('presence:sync', { presences });
        socket.emit('steam:playing_sync', { playing: getNowPlaying(contactIds) });
        const latencies: Record<string, number> = {};
        for (const id of contactIds) {
          const ms = userLatency.get(id);
          if (ms !== undefined) latencies[id] = ms;
        }
        socket.emit('presence:latency_sync', { latencies });
        return emitToContacts(
          userId,
          'presence:update',
          { userId, status: effectiveStatus },
          contactIds,
        );
      })
      .catch((err) => console.warn('Synchronisation des présences impossible :', err));
  };

  // Initial Socket.IO authentication middleware
  io.use((socket, next) => {
    resolveUser(socket);
    next();
  });

  /**
   * Detaches a socket from the user it represented: presence, voice state. Called on
   * disconnect and when the same socket re-authenticates as another account (account switch
   * without a page reload); otherwise the old account would stay "online" and its private events
   * would keep reaching the window.
   */
  const releaseSocketIdentity = (
    socket: Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>,
    userId: string | undefined,
  ) => {
    socketToUser.delete(socket.id);
    if (userId) {
      const sockets = userSockets.get(userId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          userSockets.delete(userId);
          userLatency.delete(userId);
          console.log(`🔴 Utilisateur [${userId}] désormais déconnecté (0 socket actif)`);
          voice.onUserOffline(userId);
          void emitToContacts(userId, 'presence:update', { userId, status: 'OFFLINE' });
        }
      }
    }

    voice.release(socket);
  };

  io.on(
    'connection',
    (
      socket: Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>,
    ) => {
      // Event budget per connection: 120 in a row, then 30 per second. Beyond that, events
      // are ignored; a connection that keeps going (300 ignored within 10 s) is dropped.
      let tokens = EVENT_BURST;
      let refilledAt = Date.now();
      let dropped = 0;
      let droppedSince = Date.now();
      socket.use((_packet, next) => {
        const now = Date.now();
        tokens = Math.min(EVENT_BURST, tokens + ((now - refilledAt) / 1000) * EVENT_RATE_PER_SEC);
        refilledAt = now;
        if (tokens >= 1) {
          tokens -= 1;
          return next();
        }
        if (now - droppedSince > 10_000) {
          dropped = 0;
          droppedSince = now;
        }
        if (++dropped >= EVENT_DROP_LIMIT) socket.disconnect(true);
      });

      // Language of this connection (sent by the web app): acks, errors and e-mails follow it
      let locale = pickLocale(
        socket.handshake.auth?.locale ?? socket.handshake.headers['accept-language'],
      );
      socket.on('session:locale', (value) => {
        locale = pickLocale(value);
      });
      socket.use((packet, next) => {
        const ack = packet[packet.length - 1];
        if (typeof ack === 'function')
          packet[packet.length - 1] = (res: unknown) => ack(translatePayload(res, locale));
        runWithLocale(locale, next);
      });
      const emit = socket.emit.bind(socket) as (event: string, ...args: unknown[]) => boolean;
      (socket as unknown as { emit: typeof emit }).emit = (event, ...args) =>
        emit(event, ...args.map((arg) => translatePayload(arg, locale)));

      let currentUser = resolveUser(socket);
      music.register(socket);
      arena.register(socket);

      // Did the identity change (re-authentication, disconnect) during a database read?
      // If so, the result of that read must not record anything any more (otherwise a "ghost" account
      // stays online and the old account's private room gets joined).
      const isStillIdentity = (userId: string) =>
        socket.connected && socket.data.user?.sub === userId;

      if (currentUser) {
        const handshakeUser = currentUser;
        AuthService.getUserById(handshakeUser.sub)
          .then(async (dbUser) => {
            if (!isStillIdentity(handshakeUser.sub)) return;
            if (!dbUser) {
              const reason = await AuthService.getUnavailableAccountError(handshakeUser.sub);
              socket.emit('error', reason);
              if (reason.code === 'ACCOUNT_SUSPENDED') {
                socket.disconnect(true);
                return;
              }
              socket.emit('user:deleted', {
                userId: handshakeUser.sub,
                username: handshakeUser.username,
              });
              socket.disconnect(true);
              return;
            }
            socket.join(`user:${handshakeUser.sub}`);
            registerUserSocket(socket, handshakeUser.sub, handshakeUser.username);
          })
          .catch(() => {
            if (!isStillIdentity(handshakeUser.sub)) return;
            socket.join(`user:${handshakeUser.sub}`);
            registerUserSocket(socket, handshakeUser.sub, handshakeUser.username);
          });
      } else {
        console.log(`🔌 Connexion socket invité / en attente : ${socket.id}`);
      }

      // Authenticates the socket on the fly (e.g. after login without a hard reconnect)
      socket.on('auth:authenticate', async ({ token, initialStatus }) => {
        if (!token || typeof token !== 'string') return;
        const payload = AuthService.verifyAccessToken(token);
        if (payload) {
          // Account switch on the same socket: forget the old account entirely
          // (presence, voice, and all its rooms: private messages, servers, channels)
          const previousUserId = socket.data.user?.sub || socketToUser.get(socket.id);
          if (previousUserId && previousUserId !== payload.sub) {
            releaseSocketIdentity(socket, previousUserId);
            music.release(socket);
            for (const room of socket.rooms) {
              if (room !== socket.id) socket.leave(room);
            }
            console.log(
              `🔁 Socket ${socket.id} : changement de compte (${previousUserId} → ${payload.sub})`,
            );
          }

          // Set synchronously (before any `await`): events emitted right after
          // (channel:join, server:join…) see the authenticated user immediately.
          socket.data.user = payload;
          currentUser = payload;

          const dbUser = await AuthService.getUserById(payload.sub);
          // Another authentication (or a disconnect) happened during the read: stop here
          if (!isStillIdentity(payload.sub)) return;
          if (!dbUser) {
            socket.data.user = undefined;
            currentUser = null;
            const reason = await AuthService.getUnavailableAccountError(payload.sub);
            socket.emit('error', reason);
            if (reason.code === 'ACCOUNT_SUSPENDED') {
              socket.disconnect(true);
              return;
            }
            socket.emit('user:deleted', { userId: payload.sub, username: payload.username });
            socket.disconnect(true);
            return;
          }

          socket.join(`user:${payload.sub}`);
          console.log(
            `🔑 Socket ${socket.id} authentifié avec succès : ${payload.username} (${payload.sub})`,
          );

          registerUserSocket(socket, payload.sub, payload.username, initialStatus);

          socket.emit('auth:success', {
            user: dbUser,
          });
        } else {
          console.warn(`⚠️ Échec authentification socket ${socket.id} : Token invalide ou expiré`);
          socket.emit('error', {
            code: 'AUTH_FAILED',
            message: 'Token d’authentification invalide ou expiré',
          });
        }
      });

      // Network round-trip latency test
      socket.on('system:ping', (callback) => {
        if (typeof callback === 'function') callback();
      });

      // The app's real latency, shown to contacts (member card, signal bars)
      let lastLatencyReport = 0;
      socket.on('system:latency', (data) => {
        const user = resolveUser(socket);
        const ms = data?.ms;
        if (!user || typeof ms !== 'number' || !Number.isInteger(ms) || ms < 1 || ms > 10_000)
          return;
        const now = Date.now();
        if (now - lastLatencyReport < LATENCY_REPORT_MS - 2000) return;
        lastLatencyReport = now;
        const previous = userLatency.get(user.sub);
        userLatency.set(user.sub, ms);
        // Small changes are not announced: less traffic for contacts
        if (previous === undefined || Math.abs(previous - ms) >= 10) {
          void emitToContacts(user.sub, 'presence:latency', { userId: user.sub, ms });
        }
      });

      // Join a server room for live updates (members, etc.)
      // Server members only.
      socket.on('server:join', async ({ serverId }) => {
        const user = resolveUser(socket);
        if (!user) return;
        if (await isServerMember(user.sub, serverId)) {
          socket.join(`server:${serverId}`);
        }
      });

      // Leave a server room
      socket.on('server:leave', ({ serverId }) => {
        socket.leave(`server:${serverId}`);
      });

      // Join a channel
      // Restricted to members of the channel's server: without this check,
      // anyone could listen to the messages of a channel whose id they know.
      // "channel:leave" can arrive during the check: the pending join is then cancelled.
      const pendingChannelJoins = new Set<string>();
      socket.on('channel:join', async ({ channelId }) => {
        const user = resolveUser(socket);
        if (!user) return;
        pendingChannelJoins.add(channelId);
        const isMember = await getChannelServerIdIfMember(user.sub, channelId);
        const stillWanted = pendingChannelJoins.delete(channelId);
        if (!isMember || !stillWanted || !isStillIdentity(user.sub)) return;
        socket.join(`channel:${channelId}`);
        console.log(`📥 [${user.username}] a rejoint le salon channel:${channelId}`);
      });

      // Leave a channel
      socket.on('channel:leave', ({ channelId }) => {
        pendingChannelJoins.delete(channelId);
        socket.leave(`channel:${channelId}`);
        const user = resolveUser(socket);
        console.log(`📤 [${user?.username || 'Anonyme'}] a quitté le salon channel:${channelId}`);
      });

      voice.register(socket);

      // "Typing" indicator
      // "Typing…" indicators: the client sends one on every keystroke; only one every 2 s is relayed
      const typingRelayedAt = new Map<string, number>();
      const shouldRelayTyping = (key: string, isTyping: boolean) => {
        const last = typingRelayedAt.get(key);
        const now = Date.now();
        if (!isTyping) {
          if (last === undefined) return false; // nothing announced: nothing to remove
          typingRelayedAt.delete(key);
          return true;
        }
        if (last !== undefined && now - last < TYPING_RELAY_MS) return false;
        if (typingRelayedAt.size > 100) typingRelayedAt.clear();
        typingRelayedAt.set(key, now);
        return true;
      };

      registerChannelMessageHandlers(io, socket, { shouldRelayTyping, notifyChannelActivity });
      registerDmHandlers(io, socket, { shouldRelayTyping });

      socket.on('friend:invite_response', async ({ serverId, inviterId, status }) => {
        const user = resolveUser(socket);
        if (!user || !inviterId || !(await FriendService.canDirectMessage(user.sub, inviterId)))
          return;
        console.log(
          `📩 Réponse d'invitation au serveur [${serverId}] de [${user.username}] vers l'inviteur [${inviterId}] : ${status}`,
        );
        io.to(`user:${inviterId}`).emit('friend:invite_response', {
          serverId,
          friendId: user.sub,
          status,
        });
      });

      // Explicit user status update (ONLINE, IDLE, DND, OFFLINE)
      socket.on('user:status_change', ({ status }) => {
        const user = resolveUser(socket);
        if (!user) return;
        if (
          ['ONLINE', 'IDLE', 'DND', 'OFFLINE'].includes(status) &&
          userCustomStatus.get(user.sub) !== status
        ) {
          console.log(`📡 Statut modifié pour [${user.username}] (${user.sub}) -> ${status}`);
          userCustomStatus.set(user.sub, status);
          void emitToContacts(user.sub, 'presence:update', { userId: user.sub, status });
        }
      });

      socket.on('disconnect', (reason) => {
        const user = resolveUser(socket);
        const userId = user?.sub || socketToUser.get(socket.id);
        console.log(
          `❌ Déconnexion socket : ${socket.id} (${user?.username || userId || 'Anonyme'}, raison: ${reason})`,
        );
        releaseSocketIdentity(socket, userId);
        music.release(socket);

        // Gone while typing: the others stop seeing "… is typing" right away
        if (user) {
          for (const key of typingRelayedAt.keys()) {
            const [kind, id] = [key.slice(0, 1), key.slice(2)];
            if (kind === 'c') {
              io.to(`channel:${id}`).emit('typing:update', {
                channelId: id,
                userId: user.sub,
                username: user.username,
                isTyping: false,
              });
            } else {
              io.to(`user:${id}`).emit('dm:typing', { senderId: user.sub, isTyping: false });
            }
          }
          typingRelayedAt.clear();
        }
      });
    },
  );

  return io;
}
