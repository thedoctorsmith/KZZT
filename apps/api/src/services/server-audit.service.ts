import { and, desc, eq } from 'drizzle-orm';
import type { ServerAuditAction, ServerAuditEntry } from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { UserError } from '../config/publicError.js';

/** Readable label of an account ("name#0000"), frozen in the log at the time of the action. */
export async function userLabel(userId: string): Promise<string | null> {
  const u = await db.query.users.findFirst({
    where: eq(schema.users.id, userId),
    columns: { username: true, discriminator: true },
  });
  return u ? `${u.username}#${u.discriminator}` : null;
}

/**
 * A server's moderation log: who did what, when. Readable by the server owner and
 * admins. Never records the text of a message.
 */
export class ServerAuditService {
  /** Records an action; a write error must never make the action itself fail. */
  static async log(
    serverId: string,
    actorId: string,
    action: ServerAuditAction,
    targetLabel: string | null,
    details?: Record<string, string> | null,
  ): Promise<void> {
    try {
      await db.insert(schema.serverAuditLog).values({
        serverId,
        actorId,
        action,
        targetLabel: targetLabel?.slice(0, 255) ?? null,
        details: details && Object.keys(details).length ? details : null,
      });
    } catch (err) {
      console.error('❌ Écriture du journal du serveur impossible :', err);
    }
  }

  /** The server's last 200 actions; owner and admins only. */
  static async list(serverId: string, requesterId: string): Promise<ServerAuditEntry[]> {
    const server = await db.query.servers.findFirst({
      where: eq(schema.servers.id, serverId),
      columns: { ownerId: true },
    });
    if (!server) throw new UserError('Serveur introuvable');
    if (server.ownerId !== requesterId) {
      const member = await db.query.serverMembers.findFirst({
        where: and(
          eq(schema.serverMembers.serverId, serverId),
          eq(schema.serverMembers.userId, requesterId),
        ),
        columns: { role: true },
      });
      if (!member || (member.role !== 'OWNER' && member.role !== 'ADMIN')) {
        throw new UserError('Journal réservé au propriétaire et aux admins du serveur.');
      }
    }

    const rows = await db
      .select({
        id: schema.serverAuditLog.id,
        action: schema.serverAuditLog.action,
        targetLabel: schema.serverAuditLog.targetLabel,
        details: schema.serverAuditLog.details,
        createdAt: schema.serverAuditLog.createdAt,
        actorId: schema.users.id,
        actorName: schema.users.username,
        actorTag: schema.users.discriminator,
      })
      .from(schema.serverAuditLog)
      .leftJoin(schema.users, eq(schema.users.id, schema.serverAuditLog.actorId))
      .where(eq(schema.serverAuditLog.serverId, serverId))
      .orderBy(desc(schema.serverAuditLog.createdAt))
      .limit(200);

    return rows.map((r) => ({
      id: r.id,
      actor: r.actorId
        ? { id: r.actorId, username: r.actorName!, discriminator: r.actorTag! }
        : null,
      action: r.action as ServerAuditAction,
      targetLabel: r.targetLabel,
      details: r.details ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
