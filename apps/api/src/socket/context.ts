import { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents, DmCallEvent } from '@kzzt/shared';
import { and, eq } from 'drizzle-orm';
import { AuthService, TokenPayload } from '../services/auth.service.js';
import { db, schema } from '../db/index.js';

// Shared by the socket modules: membership checks, identity of a socket, flood limits
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function isServerMember(userId: string, serverId: unknown): Promise<boolean> {
  if (typeof serverId !== 'string' || !UUID_REGEX.test(serverId)) return false;
  try {
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, serverId),
        eq(schema.serverMembers.userId, userId),
      ),
      columns: { userId: true },
    });
    return Boolean(member);
  } catch {
    return false;
  }
}

/** Returns the channel's server id if the user is a member of it, otherwise null. */
export async function getChannelServerIdIfMember(
  userId: string,
  channelId: unknown,
): Promise<string | null> {
  if (typeof channelId !== 'string' || !UUID_REGEX.test(channelId)) return null;
  try {
    const channel = await db.query.channels.findFirst({
      where: eq(schema.channels.id, channelId),
      columns: { serverId: true },
    });
    if (!channel) return null;
    return (await isServerMember(userId, channel.serverId)) ? channel.serverId : null;
  } catch {
    return null;
  }
}

/** The real channel of a channel message (never the one claimed by the client). */
export async function getMessageChannelId(messageId: unknown): Promise<string | null> {
  if (typeof messageId !== 'string' || !UUID_REGEX.test(messageId)) return null;
  const msg = await db.query.messages.findFirst({
    where: eq(schema.messages.id, messageId),
    columns: { channelId: true },
  });
  return msg?.channelId ?? null;
}

/** The real participants of a private message. */
export async function getDmParticipants(
  messageId: unknown,
): Promise<{ senderId: string; recipientId: string; callEvent: DmCallEvent | null } | null> {
  if (typeof messageId !== 'string' || !UUID_REGEX.test(messageId)) return null;
  const [dm] = await db
    .select({
      senderId: schema.directMessages.senderId,
      recipientId: schema.directMessages.recipientId,
      callEvent: schema.directMessages.callEvent,
    })
    .from(schema.directMessages)
    .where(eq(schema.directMessages.id, messageId))
    .limit(1);
  return dm ?? null;
}

export interface SocketData {
  user?: TokenPayload;
}

export type AppSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
export type AppServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export function resolveUser(
  socket: Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>,
  tokenParam?: string,
): TokenPayload | null {
  if (socket.data.user) {
    return socket.data.user;
  }
  const token =
    tokenParam ||
    (typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : undefined);
  if (token) {
    const payload = AuthService.verifyAccessToken(token);
    if (payload) {
      socket.data.user = payload;
      return payload;
    }
  }
  return null;
}

// Flood control: event budget per connection and connection count per account
export const EVENT_BURST = 120;
export const EVENT_RATE_PER_SEC = 30;
export const EVENT_DROP_LIMIT = 300;
export const MAX_SOCKETS_PER_USER = 10;
export const TYPING_RELAY_MS = 2000;

// WebSocket rate limiter (anti-spam)
const userMessageRateMap = new Map<string, { count: number; resetAt: number }>();
// Channel and private messages combined: 5 per 5-second window per account
export const MESSAGE_BURST = 5;
export const MESSAGE_WINDOW_MS = 5000;

export function checkSocketRateLimit(userId: string, maxMessages = 10, windowMs = 1000): boolean {
  const now = Date.now();
  const entry = userMessageRateMap.get(userId);
  if (!entry || now > entry.resetAt) {
    userMessageRateMap.set(userId, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxMessages) {
    return false;
  }
  entry.count++;
  return true;
}

// Periodic cleanup of the rate limiter memory (every 5 minutes)
// Periodic cleanup (a single timer for the whole process)
setInterval(() => {
  const now = Date.now();
  for (const [userId, entry] of userMessageRateMap.entries()) {
    if (now > entry.resetAt) {
      userMessageRateMap.delete(userId);
    }
  }
}, 300000);
