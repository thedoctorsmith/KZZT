import { db, schema } from '../db/index.js';
import { desc, eq, inArray } from 'drizzle-orm';
import type { AdminAuditEntry } from '@kzzt/shared';

/** Request fields copied into the log (never a password or message content). */
const LOGGED_FIELDS = [
  'emailVerified',
  'reason',
  'durationDays',
  'status',
  'note',
  'reportId',
  'open',
  'name',
] as const;

/**
 * Admin action log (accountability required by the GDPR: who did what, when).
 */
export class AuditService {
  /** Masks an address: "alice@example.com" → "al•••@ex•••.com". */
  static maskEmail(email: string): string {
    const [local = '', domain = ''] = email.split('@');
    const dot = domain.lastIndexOf('.');
    const name = dot > 0 ? domain.slice(0, dot) : domain;
    const tld = dot > 0 ? domain.slice(dot) : '';
    return `${local.slice(0, 2)}•••@${name.slice(0, 2)}•••${tld}`;
  }

  /** Readable name of an admin route's target, captured BEFORE the action (a deletion would erase it). */
  static async describeTarget(params: Record<string, string | undefined>): Promise<{
    targetType: string | null;
    targetId: string | null;
    targetLabel: string | null;
  }> {
    try {
      if (params.userId) {
        const u = await db.query.users.findFirst({
          where: eq(schema.users.id, params.userId),
          columns: { username: true, discriminator: true },
        });
        return {
          targetType: 'USER',
          targetId: params.userId,
          targetLabel: u ? `${u.username}#${u.discriminator}` : null,
        };
      }
      if (params.serverId) {
        const s = await db.query.servers.findFirst({
          where: eq(schema.servers.id, params.serverId),
          columns: { name: true },
        });
        return { targetType: 'SERVER', targetId: params.serverId, targetLabel: s?.name ?? null };
      }
      if (params.channelId) {
        const c = await db.query.channels.findFirst({
          where: eq(schema.channels.id, params.channelId),
          columns: { name: true },
          with: { server: { columns: { name: true } } },
        });
        return {
          targetType: 'CHANNEL',
          targetId: params.channelId,
          targetLabel: c ? `${c.server?.name ?? '?'} › #${c.name}` : null,
        };
      }
      if (params.attachmentId) {
        const a = await db.query.messageAttachments.findFirst({
          where: eq(schema.messageAttachments.id, params.attachmentId),
          columns: { filename: true },
        });
        return {
          targetType: 'FILE',
          targetId: params.attachmentId,
          targetLabel: a?.filename ?? null,
        };
      }
      if (params.soundId) {
        const r = await db.query.keyboardSoundProfiles.findFirst({
          where: eq(schema.keyboardSoundProfiles.id, params.soundId),
          columns: { name: true },
        });
        return {
          targetType: 'KEYBOARD_SOUND',
          targetId: params.soundId,
          targetLabel: r?.name ?? null,
        };
      }
      if (params.reportId) {
        const r = await db.query.reports.findFirst({
          where: eq(schema.reports.id, params.reportId),
          columns: { reason: true, targetType: true, reportedUserId: true },
        });
        let label: string | null = null;
        if (r) {
          const reported = r.reportedUserId
            ? await db.query.users.findFirst({
                where: eq(schema.users.id, r.reportedUserId),
                columns: { username: true },
              })
            : null;
          label = `${r.targetType} / ${r.reason}${reported ? ` → ${reported.username}` : ''}`;
        }
        return { targetType: 'REPORT', targetId: params.reportId, targetLabel: label };
      }
    } catch {}
    return { targetType: null, targetId: null, targetLabel: null };
  }

  static async log(
    adminId: string,
    action: string,
    target: { targetType: string | null; targetId: string | null; targetLabel: string | null },
    body: unknown,
  ) {
    const details: Record<string, unknown> = {};
    if (body && typeof body === 'object') {
      for (const key of LOGGED_FIELDS) {
        const value = (body as Record<string, unknown>)[key];
        if (value !== undefined && value !== null && value !== '') details[key] = value;
      }
    }
    await db.insert(schema.adminAuditLog).values({
      adminId,
      action: action.slice(0, 80),
      ...target,
      targetLabel: target.targetLabel?.slice(0, 255) ?? null,
      details: Object.keys(details).length ? details : null,
    });
  }

  static async list(limit = 200): Promise<AdminAuditEntry[]> {
    const rows = await db
      .select()
      .from(schema.adminAuditLog)
      .orderBy(desc(schema.adminAuditLog.createdAt))
      .limit(limit);
    const adminIds = [
      ...new Set(rows.map((r) => r.adminId).filter((id): id is string => Boolean(id))),
    ];
    const admins = adminIds.length
      ? await db
          .select({
            id: schema.users.id,
            username: schema.users.username,
            discriminator: schema.users.discriminator,
          })
          .from(schema.users)
          .where(inArray(schema.users.id, adminIds))
      : [];
    const byId = new Map(admins.map((a) => [a.id, a]));
    return rows.map((r) => ({
      id: r.id,
      admin: r.adminId ? (byId.get(r.adminId) ?? null) : null,
      action: r.action,
      targetType: r.targetType,
      targetId: r.targetId,
      targetLabel: r.targetLabel,
      details: r.details ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
