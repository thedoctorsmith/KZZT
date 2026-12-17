import { db } from '../db/index.js';
import { users, refreshTokens, reports } from '../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { formatSuspensionMessage } from './auth.service.js';
import { getIO } from '../socket/index.js';
import { ReportService } from './report.service.js';
import { UserError } from '../config/publicError.js';

/**
 * Platform administration sanctions (account suspension).
 */
export class ModerationService {
  /**
   * Suspends an account: sign-in and session renewal refused, open sessions revoked
   * and realtime windows cut off (with the reason). The person's content stays in place.
   */
  static async suspendUser(
    adminId: string,
    targetId: string,
    options: { reason?: string | null; durationDays?: number | null; reportId?: string | null },
  ) {
    if (targetId === adminId)
      throw new UserError('Vous ne pouvez pas suspendre votre propre compte.');
    const target = await db.query.users.findFirst({ where: eq(users.id, targetId) });
    if (!target || target.deletedAt) throw new UserError('Utilisateur introuvable.');
    if (target.isAdmin)
      throw new UserError(
        "Un administrateur ne peut pas être suspendu : retirez-lui d'abord ce rôle.",
      );

    const reason = options.reason?.trim() || null;
    const until = options.durationDays
      ? new Date(Date.now() + options.durationDays * 24 * 60 * 60 * 1000)
      : null;

    await db
      .update(users)
      .set({
        suspendedAt: new Date(),
        suspendedUntil: until,
        suspensionReason: reason,
        suspendedBy: adminId,
        updatedAt: new Date(),
      })
      .where(eq(users.id, targetId));
    await db.delete(refreshTokens).where(eq(refreshTokens.userId, targetId));

    const io = getIO();
    if (io) {
      io.to(`user:${targetId}`).emit('error', {
        code: 'ACCOUNT_SUSPENDED',
        message: formatSuspensionMessage({ until, reason }),
      });
      io.in(`user:${targetId}`).disconnectSockets(true);
    }

    if (options.reportId) {
      await db
        .update(reports)
        .set({
          status: 'RESOLVED',
          resolutionNote: until
            ? `Compte suspendu ${options.durationDays} jour(s).`
            : 'Compte suspendu pour une durée indéterminée.',
          resolvedBy: adminId,
          resolvedAt: new Date(),
        })
        .where(and(eq(reports.id, options.reportId), eq(reports.status, 'OPEN')));
      ReportService.notifyAdmins().catch(() => {});
    }
    return { success: true, suspendedUntil: until ? until.toISOString() : null };
  }

  static async unsuspendUser(targetId: string) {
    const [updated] = await db
      .update(users)
      .set({
        suspendedAt: null,
        suspendedUntil: null,
        suspensionReason: null,
        suspendedBy: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, targetId))
      .returning({ id: users.id });
    if (!updated) throw new UserError('Utilisateur introuvable.');
    return { success: true };
  }
}
