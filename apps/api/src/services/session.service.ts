import crypto from 'crypto';
import { and, eq, gt, ne } from 'drizzle-orm';
import { db, schema } from '../db/index.js';
import { getIO } from '../socket/index.js';

export interface SessionInfo {
  id: string;
  device: string;
  signedInAt: string;
  lastUsedAt: string;
  current: boolean;
}

// Access tokens live 15 minutes: a revoked session is refused for that long
const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;

// shortcut: in-memory list, valid while the API runs as a single process; move to Redis with several instances
const revokedSessions = new Map<string, number>();

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

/**
 * Signed-in devices of an account: one session per sign-in, kept across refresh-token rotations
 * (session_id), so it can be listed and closed one by one.
 */
export class SessionService {
  /** True when the access token belongs to a session closed less than 15 minutes ago. */
  static isRevoked(sessionId: string | undefined): boolean {
    if (!sessionId) return false;
    const until = revokedSessions.get(sessionId);
    if (until === undefined) return false;
    if (until > Date.now()) return true;
    revokedSessions.delete(sessionId);
    return false;
  }

  /** Session of a refresh token (cookie), to recognise "this device". */
  static async sessionIdOfRefreshToken(rawRefreshToken?: string): Promise<string | null> {
    if (!rawRefreshToken) return null;
    const row = await db.query.refreshTokens.findFirst({
      where: eq(schema.refreshTokens.tokenHash, sha256(rawRefreshToken)),
      columns: { sessionId: true },
    });
    return row?.sessionId ?? null;
  }

  static async list(userId: string, currentSessionId: string | null): Promise<SessionInfo[]> {
    const rows = await db
      .select({
        sessionId: schema.refreshTokens.sessionId,
        device: schema.refreshTokens.device,
        signedInAt: schema.refreshTokens.signedInAt,
        createdAt: schema.refreshTokens.createdAt,
      })
      .from(schema.refreshTokens)
      .where(
        and(
          eq(schema.refreshTokens.userId, userId),
          gt(schema.refreshTokens.expiresAt, new Date()),
        ),
      );

    // Several rows per session during the 60 s rotation grace period: keep the newest
    const sessions = new Map<string, SessionInfo>();
    for (const row of rows) {
      const lastUsedAt = row.createdAt.toISOString();
      const existing = sessions.get(row.sessionId);
      if (existing && existing.lastUsedAt >= lastUsedAt) continue;
      sessions.set(row.sessionId, {
        id: row.sessionId,
        device: row.device,
        signedInAt: row.signedInAt.toISOString(),
        lastUsedAt,
        current: row.sessionId === currentSessionId,
      });
    }
    return [...sessions.values()].sort((a, b) =>
      a.current ? -1 : b.current ? 1 : b.lastUsedAt.localeCompare(a.lastUsedAt),
    );
  }

  /**
   * Closes sessions of an account: `only` one of them, or all of them except `keep`.
   * Their refresh tokens are deleted, their access tokens refused and their sockets disconnected.
   */
  static async revoke(
    userId: string,
    options: { only?: string; keep?: string | null } = {},
  ): Promise<number> {
    const conditions = [eq(schema.refreshTokens.userId, userId)];
    if (options.only) conditions.push(eq(schema.refreshTokens.sessionId, options.only));
    if (options.keep) conditions.push(ne(schema.refreshTokens.sessionId, options.keep));

    const deleted = await db
      .delete(schema.refreshTokens)
      .where(and(...conditions))
      .returning({ sessionId: schema.refreshTokens.sessionId });
    const sessionIds = [...new Set(deleted.map((row) => row.sessionId))];
    if (sessionIds.length === 0) return 0;

    const until = Date.now() + ACCESS_TOKEN_TTL_MS;
    for (const id of sessionIds) revokedSessions.set(id, until);

    const io = getIO();
    if (io) {
      const sockets = await io.in(`user:${userId}`).fetchSockets();
      for (const socket of sockets) {
        const sid = (socket.data as { user?: { sid?: string } }).user?.sid;
        if (sid && sessionIds.includes(sid)) socket.disconnect(true);
      }
    }
    return sessionIds.length;
  }

  /** Remembers a device label; returns true the first time it is seen for this account. */
  static async rememberDevice(userId: string, knownDevices: string[], device: string) {
    if (knownDevices.includes(device)) return false;
    // Bounded list: the oldest labels drop out
    const next = [...knownDevices, device].slice(-20);
    await db.update(schema.users).set({ knownDevices: next }).where(eq(schema.users.id, userId));
    return true;
  }
}
