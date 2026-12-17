import { and, desc, eq, gte, isNotNull, isNull, sql } from 'drizzle-orm';
import {
  FEEDBACK_PER_DAY,
  FEEDBACK_TYPE_LABELS,
  type AdminFeedbackItem,
  type CreateFeedbackInput,
  type FeedbackStatus,
  type MyFeedbackItem,
} from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { SecurityAlertService } from './security-alert.service.js';
import { getIO } from '../socket/index.js';
import { UserError } from '../config/publicError.js';

/** App feedback (bug, idea…) sent from the help panel, handled in the console › Retours. */
export class FeedbackService {
  static async create(userId: string, input: CreateFeedbackInput): Promise<void> {
    const [recent] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.feedback)
      .where(
        and(
          eq(schema.feedback.userId, userId),
          gte(schema.feedback.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)),
        ),
      );
    if ((recent?.n ?? 0) >= FEEDBACK_PER_DAY) {
      throw new UserError('Vous avez déjà envoyé plusieurs retours aujourd’hui. Réessayez demain.');
    }
    await db
      .insert(schema.feedback)
      .values({ userId, type: input.type, message: input.message, context: input.context });
    // On Telegram: the type only, never the text (it may contain personal information)
    const open = await this.countOpen();
    void SecurityAlertService.notify(
      `feedback:${userId}`,
      `Nouveau retour : ${FEEDBACK_TYPE_LABELS[input.type]}. ${open} à traiter dans la console › Retours.`,
    );
  }

  static async countOpen(): Promise<number> {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.feedback)
      .where(eq(schema.feedback.status, 'OPEN'));
    return row?.n ?? 0;
  }

  static async list(status: FeedbackStatus | 'ALL'): Promise<AdminFeedbackItem[]> {
    const rows = await db
      .select({
        id: schema.feedback.id,
        type: schema.feedback.type,
        message: schema.feedback.message,
        context: schema.feedback.context,
        status: schema.feedback.status,
        createdAt: schema.feedback.createdAt,
        reply: schema.feedback.reply,
        repliedAt: schema.feedback.repliedAt,
        authorId: schema.users.id,
        username: schema.users.username,
        discriminator: schema.users.discriminator,
      })
      .from(schema.feedback)
      .leftJoin(schema.users, eq(schema.feedback.userId, schema.users.id))
      .where(status === 'ALL' ? undefined : eq(schema.feedback.status, status))
      .orderBy(desc(schema.feedback.createdAt))
      .limit(200);
    return rows.map((r) => ({
      id: r.id,
      type: r.type as AdminFeedbackItem['type'],
      message: r.message,
      context: r.context,
      status: r.status as FeedbackStatus,
      createdAt: r.createdAt.toISOString(),
      author: r.authorId
        ? { id: r.authorId, username: r.username!, discriminator: r.discriminator! }
        : null,
      reply: r.reply,
      repliedAt: r.repliedAt?.toISOString() ?? null,
    }));
  }

  /** Team reply: the feedback is marked handled and its author sees a dot on the help button. */
  static async reply(adminId: string, id: string, reply: string): Promise<boolean> {
    const [updated] = await db
      .update(schema.feedback)
      .set({
        reply,
        repliedAt: new Date(),
        replySeenAt: null,
        status: 'DONE',
        resolvedBy: adminId,
        resolvedAt: new Date(),
      })
      .where(eq(schema.feedback.id, id))
      .returning({ userId: schema.feedback.userId });
    if (!updated) return false;
    if (updated.userId) {
      getIO()
        ?.to(`user:${updated.userId}`)
        .emit('feedback:replies', { unread: await this.unreadReplies(updated.userId) });
    }
    return true;
  }

  static async unreadReplies(userId: string): Promise<number> {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.feedback)
      .where(
        and(
          eq(schema.feedback.userId, userId),
          isNotNull(schema.feedback.reply),
          isNull(schema.feedback.replySeenAt),
        ),
      );
    return row?.n ?? 0;
  }

  /** The author's feedback (most recent); displayed replies are marked read. */
  static async listMine(userId: string): Promise<MyFeedbackItem[]> {
    const rows = await db
      .select()
      .from(schema.feedback)
      .where(eq(schema.feedback.userId, userId))
      .orderBy(desc(schema.feedback.createdAt))
      .limit(20);
    await db
      .update(schema.feedback)
      .set({ replySeenAt: new Date() })
      .where(
        and(
          eq(schema.feedback.userId, userId),
          isNotNull(schema.feedback.reply),
          isNull(schema.feedback.replySeenAt),
        ),
      );
    return rows.map((r) => ({
      id: r.id,
      type: r.type as MyFeedbackItem['type'],
      message: r.message,
      status: r.status as FeedbackStatus,
      createdAt: r.createdAt.toISOString(),
      reply: r.reply,
      repliedAt: r.repliedAt?.toISOString() ?? null,
    }));
  }

  static async setStatus(adminId: string, id: string, status: FeedbackStatus): Promise<boolean> {
    const updated = await db
      .update(schema.feedback)
      .set({
        status,
        resolvedBy: status === 'DONE' ? adminId : null,
        resolvedAt: status === 'DONE' ? new Date() : null,
      })
      .where(eq(schema.feedback.id, id))
      .returning({ id: schema.feedback.id });
    return updated.length > 0;
  }
}
