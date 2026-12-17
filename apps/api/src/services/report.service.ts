import { db } from '../db/index.js';
import {
  reports,
  users,
  messages,
  messageAttachments,
  channels,
  servers,
  serverMembers,
  directMessages,
} from '../db/schema.js';
import { and, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import {
  REPORT_REASON_LABELS,
  type AdminReportItem,
  type CreateReportInput,
  type ReportReason,
  type ReportStatus,
} from '@kzzt/shared';
import { SecurityAlertService } from './security-alert.service.js';
import { AccountService } from './account.service.js';
import { getActiveSuspension } from './auth.service.js';
import { getIO } from '../socket/index.js';
import { UserError } from '../config/publicError.js';

const MAX_REPORTS_PER_DAY = 30;

/**
 * Reports (DSA): any user can report a channel message, a private message they received
 * or a profile; the platform administrator handles them from the admin panel.
 */
export class ReportService {
  /** Tells signed-in administrators the new open report count (shield badge). */
  static async notifyAdmins() {
    const io = getIO();
    if (!io) return;
    const count = await this.countOpen();
    // Only administrators with console access (2FA on) receive the counter
    const admins = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.isAdmin, true), isNotNull(users.twoFactorEnabledAt)));
    for (const admin of admins) io.to(`user:${admin.id}`).emit('admin:reports_open', { count });
  }

  static async createReport(reporterId: string, input: CreateReportInput) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [recent] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reports)
      .where(and(eq(reports.reporterId, reporterId), gte(reports.createdAt, since)));
    if ((recent?.count ?? 0) >= MAX_REPORTS_PER_DAY) {
      throw new UserError('Trop de signalements envoyés aujourd’hui. Réessayez demain.');
    }

    let target: {
      reportedUserId: string;
      messageId: string | null;
      serverId: string | null;
      context: string;
      contentSnapshot: string | null;
      attachmentsSnapshot: Array<{ url: string; filename?: string }>;
    };

    if (input.targetType === 'MESSAGE') {
      const [row] = await db
        .select({
          id: messages.id,
          authorId: messages.authorId,
          content: messages.content,
          serverId: servers.id,
          serverName: servers.name,
          channelName: channels.name,
        })
        .from(messages)
        .innerJoin(channels, eq(messages.channelId, channels.id))
        .innerJoin(servers, eq(channels.serverId, servers.id))
        .where(eq(messages.id, input.messageId!));
      if (!row) throw new UserError('Message introuvable.');

      const membership = await db.query.serverMembers.findFirst({
        where: and(eq(serverMembers.serverId, row.serverId), eq(serverMembers.userId, reporterId)),
        columns: { id: true },
      });
      if (!membership) throw new UserError('Message introuvable.');
      if (row.authorId === reporterId)
        throw new UserError('Vous ne pouvez pas signaler votre propre message.');

      const files = await db
        .select({ url: messageAttachments.url, filename: messageAttachments.filename })
        .from(messageAttachments)
        .where(eq(messageAttachments.messageId, row.id));
      target = {
        reportedUserId: row.authorId,
        messageId: row.id,
        serverId: row.serverId,
        context: `${row.serverName} › #${row.channelName}`.slice(0, 200),
        contentSnapshot: row.content,
        attachmentsSnapshot: files,
      };
    } else if (input.targetType === 'DM') {
      const dm = await db.query.directMessages.findFirst({
        where: eq(directMessages.id, input.messageId!),
      });
      // Only the recipient can report a private message (they are its only other reader)
      if (!dm || dm.recipientId !== reporterId) throw new UserError('Message introuvable.');
      target = {
        reportedUserId: dm.senderId,
        messageId: dm.id,
        serverId: null,
        context: 'Message privé',
        contentSnapshot: dm.content,
        attachmentsSnapshot: (Array.isArray(dm.attachments) ? dm.attachments : [])
          .filter((a: any) => typeof a?.url === 'string')
          .map((a: any) => ({ url: a.url, filename: a.filename })),
      };
    } else {
      if (input.userId === reporterId)
        throw new UserError('Vous ne pouvez pas vous signaler vous-même.');
      const reported = await db.query.users.findFirst({
        where: and(eq(users.id, input.userId!), isNull(users.deletedAt)),
        columns: { id: true },
      });
      if (!reported) throw new UserError('Utilisateur introuvable.');
      target = {
        reportedUserId: reported.id,
        messageId: null,
        serverId: null,
        context: 'Profil utilisateur',
        contentSnapshot: null,
        attachmentsSnapshot: [],
      };
    }

    // An identical report that is still open is not duplicated
    const duplicate = await db.query.reports.findFirst({
      where: and(
        eq(reports.reporterId, reporterId),
        eq(reports.status, 'OPEN'),
        target.messageId
          ? eq(reports.messageId, target.messageId)
          : and(eq(reports.targetType, 'USER'), eq(reports.reportedUserId, target.reportedUserId)),
      ),
      columns: { id: true },
    });
    if (duplicate) return { success: true, duplicate: true };

    await db.insert(reports).values({
      reporterId,
      targetType: input.targetType,
      reason: input.reason,
      details: input.details?.trim() || null,
      ...target,
    });
    this.notifyAdmins().catch(() => {});
    // On Telegram: never the reported content (it may be illegal), only enough to go and look
    this.countOpen()
      .then((open) =>
        SecurityAlertService.notify(
          `report:${target.reportedUserId}`,
          `Nouveau signalement : ${REPORT_REASON_LABELS[input.reason]} (${target.context}). ${open} à traiter dans la console › Signalements.`,
        ),
      )
      .catch(() => {});
    return { success: true, duplicate: false };
  }

  static async listReports(status: ReportStatus | 'ALL'): Promise<AdminReportItem[]> {
    const rows = await db
      .select()
      .from(reports)
      .where(status === 'ALL' ? undefined : eq(reports.status, status))
      .orderBy(desc(reports.createdAt))
      .limit(200);

    const userIds = [
      ...new Set(
        rows
          .flatMap((r) => [r.reporterId, r.reportedUserId])
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const people = userIds.length
      ? await db
          .select({
            id: users.id,
            username: users.username,
            discriminator: users.discriminator,
            deletedAt: users.deletedAt,
            suspendedAt: users.suspendedAt,
            suspendedUntil: users.suspendedUntil,
            suspensionReason: users.suspensionReason,
          })
          .from(users)
          .where(inArray(users.id, userIds))
      : [];
    const byId = new Map(people.map((p) => [p.id, p]));

    // Does the reported content still exist? (to offer deleting it)
    const channelMessageIds = rows
      .filter((r) => r.targetType === 'MESSAGE' && r.messageId)
      .map((r) => r.messageId!);
    const dmIds = rows.filter((r) => r.targetType === 'DM' && r.messageId).map((r) => r.messageId!);
    const existing = new Set<string>();
    if (channelMessageIds.length) {
      for (const m of await db
        .select({ id: messages.id })
        .from(messages)
        .where(inArray(messages.id, channelMessageIds))) {
        existing.add(m.id);
      }
    }
    if (dmIds.length) {
      for (const m of await db
        .select({ id: directMessages.id })
        .from(directMessages)
        .where(inArray(directMessages.id, dmIds))) {
        existing.add(m.id);
      }
    }

    return rows.map((r) => {
      const reporter = r.reporterId ? byId.get(r.reporterId) : undefined;
      const reported = r.reportedUserId ? byId.get(r.reportedUserId) : undefined;
      return {
        id: r.id,
        targetType: r.targetType as AdminReportItem['targetType'],
        reason: r.reason as ReportReason,
        details: r.details,
        status: r.status as ReportStatus,
        context: r.context,
        contentSnapshot: r.contentSnapshot,
        attachmentsSnapshot: r.attachmentsSnapshot ?? [],
        messageId: r.messageId,
        contentStillExists: Boolean(r.messageId && existing.has(r.messageId)),
        reporter: reporter
          ? { id: reporter.id, username: reporter.username, discriminator: reporter.discriminator }
          : null,
        reportedUser: reported
          ? {
              id: reported.id,
              username: reported.username,
              discriminator: reported.discriminator,
              isDeleted: Boolean(reported.deletedAt),
              isSuspended: Boolean(getActiveSuspension(reported)),
            }
          : null,
        resolutionNote: r.resolutionNote,
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      };
    });
  }

  static async countOpen(): Promise<number> {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reports)
      .where(eq(reports.status, 'OPEN'));
    return row?.count ?? 0;
  }

  static async updateStatus(
    adminId: string,
    reportId: string,
    status: ReportStatus,
    note?: string | null,
  ) {
    const reopened = status === 'OPEN';
    const [updated] = await db
      .update(reports)
      .set({
        status,
        resolutionNote: reopened ? null : note?.trim() || null,
        resolvedBy: reopened ? null : adminId,
        resolvedAt: reopened ? null : new Date(),
      })
      .where(eq(reports.id, reportId))
      .returning({ id: reports.id });
    if (!updated) throw new UserError('Signalement introuvable.');
    this.notifyAdmins().catch(() => {});
    return { success: true };
  }

  /**
   * Deletes the reported message (channel or private), its files, and closes every open
   * report against it.
   */
  static async removeReportedContent(adminId: string, reportId: string, note?: string | null) {
    const report = await db.query.reports.findFirst({ where: eq(reports.id, reportId) });
    if (!report) throw new UserError('Signalement introuvable.');
    if (!report.messageId || report.targetType === 'USER') {
      throw new UserError('Ce signalement ne vise pas un message : rien à supprimer.');
    }

    const io = getIO();
    if (report.targetType === 'MESSAGE') {
      const files = await db
        .select({ url: messageAttachments.url })
        .from(messageAttachments)
        .where(eq(messageAttachments.messageId, report.messageId));
      const [deleted] = await db
        .delete(messages)
        .where(eq(messages.id, report.messageId))
        .returning({ id: messages.id, channelId: messages.channelId });
      if (deleted) {
        await Promise.all(files.map((f) => AccountService.removeUploadedFile(f.url)));
        io?.to(`channel:${deleted.channelId}`).emit('message:deleted', {
          channelId: deleted.channelId,
          messageId: deleted.id,
        });
      }
    } else {
      const [deleted] = await db
        .delete(directMessages)
        .where(eq(directMessages.id, report.messageId))
        .returning({
          id: directMessages.id,
          senderId: directMessages.senderId,
          recipientId: directMessages.recipientId,
          attachments: directMessages.attachments,
        });
      if (deleted) {
        const files = (Array.isArray(deleted.attachments) ? deleted.attachments : []).map(
          (a: any) => a?.url,
        );
        await Promise.all(files.map((url) => AccountService.removeUploadedFile(url)));
        io?.to(`user:${deleted.senderId}`).emit('dm:deleted', { messageId: deleted.id });
        io?.to(`user:${deleted.recipientId}`).emit('dm:deleted', { messageId: deleted.id });
      }
    }

    await db
      .update(reports)
      .set({
        status: 'RESOLVED',
        resolutionNote: note?.trim() || 'Contenu supprimé par l’administration.',
        resolvedBy: adminId,
        resolvedAt: new Date(),
      })
      .where(
        and(
          eq(reports.messageId, report.messageId),
          or(eq(reports.status, 'OPEN'), eq(reports.id, reportId)),
        ),
      );
    this.notifyAdmins().catch(() => {});
    return { success: true };
  }
}
