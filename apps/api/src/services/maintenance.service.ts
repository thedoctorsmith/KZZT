import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, eq, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { db, schema } from '../db/index.js';
import { skinWinDay } from './arena.service.js';
import { CHANNEL_SELF_DESTRUCT_TTL_MS } from './message-payload.js';

/**
 * Automatic purges: they apply the retention periods stated in the privacy
 * policy (apps/web/src/data/legal.ts). Run two minutes after startup, then every
 * hour by startMaintenanceScheduler (index.ts), and on demand by scripts/run-maintenance.ts.
 *
 * No personal data is logged: only counters.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, '../../uploads');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Accounts whose address was never confirmed: deleted after 24 hours. */
export const UNVERIFIED_ACCOUNT_TTL_MS = DAY;
/** Handled reports and the admin log: 1 year after handling or the action. */
export const MODERATION_RECORD_TTL_MS = 365 * DAY;
/** Grace period for a file uploaded but not yet attached to a message (two-step upload). */
export const ORPHAN_UPLOAD_GRACE_MS = DAY;

/** File name as produced by routes/upload.ts (UUID + extension). */
const UPLOAD_NAME = /^[A-Za-z0-9._-]+$/;

export interface MaintenanceReport {
  unverifiedAccounts: number;
  expiredRefreshTokens: number;
  expiredEmailTokens: number;
  expiredPasswordResetTokens: number;
  oldReports: number;
  oldAuditEntries: number;
  oldArenaDailyWins: number;
  expiredEphemeralMessages: number;
  orphanUploads: number;
  orphanUploadsMode: 'off' | 'dry-run' | 'on';
}

export class MaintenanceService {
  /** Deletes accounts never confirmed for more than 24 h (also used by the admin console). */
  static async purgeUnverifiedAccounts(): Promise<{ id: string; username: string }[]> {
    const limit = new Date(Date.now() - UNVERIFIED_ACCOUNT_TTL_MS);
    const deleted = await db
      .delete(schema.users)
      .where(
        and(
          eq(schema.users.emailVerified, false),
          lt(schema.users.createdAt, limit),
          // Deleted accounts (GDPR) are kept empty: erasing them would delete their anonymized messages
          isNull(schema.users.deletedAt),
        ),
      )
      .returning({ id: schema.users.id, username: schema.users.username });

    // No announcement: an account never validated could not sign in, nobody knows it
    return deleted;
  }

  /** Expired tokens (sessions, address verification, password reset). */
  static async purgeExpiredTokens() {
    const now = new Date();
    const refresh = await db
      .delete(schema.refreshTokens)
      .where(lt(schema.refreshTokens.expiresAt, now))
      .returning({ id: schema.refreshTokens.id });
    const email = await db
      .delete(schema.emailVerificationTokens)
      .where(lt(schema.emailVerificationTokens.expiresAt, now))
      .returning({ id: schema.emailVerificationTokens.id });
    const reset = await db
      .delete(schema.passwordResetTokens)
      .where(lt(schema.passwordResetTokens.expiresAt, now))
      .returning({ id: schema.passwordResetTokens.id });
    return { refresh: refresh.length, email: email.length, reset: reset.length };
  }

  /**
   * Reports handled more than a year ago (reports still open are kept)
   * and admin log entries older than a year.
   */
  static async purgeOldModerationRecords() {
    const limit = new Date(Date.now() - MODERATION_RECORD_TTL_MS);
    const reports = await db
      .delete(schema.reports)
      .where(
        and(
          ne(schema.reports.status, 'OPEN'),
          or(
            lt(schema.reports.resolvedAt, limit),
            and(isNull(schema.reports.resolvedAt), lt(schema.reports.createdAt, limit)),
          ),
        ),
      )
      .returning({ id: schema.reports.id });
    const audit = await db
      .delete(schema.adminAuditLog)
      .where(lt(schema.adminAuditLog.createdAt, limit))
      .returning({ id: schema.adminAuditLog.id });
    // Server moderation logs: same retention as the console's
    const serverAudit = await db
      .delete(schema.serverAuditLog)
      .where(lt(schema.serverAuditLog.createdAt, limit))
      .returning({ id: schema.serverAuditLog.id });
    return { reports: reports.length, audit: audit.length + serverAudit.length };
  }

  /** Arena: the "who beat whom" detail is only needed on the same day. */
  static async purgeArenaDailyWins(): Promise<number> {
    const deleted = await db
      .delete(schema.arenaDailyWins)
      .where(lt(schema.arenaDailyWins.day, skinWinDay()))
      .returning({ winnerId: schema.arenaDailyWins.winnerId });
    return deleted.length;
  }

  /**
   * Finished self-destructing messages, in case the API timer was lost (restart):
   * channels 24 h after sending, private messages as soon as the recipient's read ends.
   */
  static async purgeExpiredEphemeralMessages(): Promise<number> {
    const channel = await db
      .delete(schema.messages)
      .where(
        and(
          isNotNull(schema.messages.selfDestruct),
          lt(schema.messages.createdAt, new Date(Date.now() - CHANNEL_SELF_DESTRUCT_TTL_MS)),
        ),
      )
      .returning({ id: schema.messages.id });
    const direct = await db
      .delete(schema.directMessages)
      .where(
        sql`(${schema.directMessages.selfDestruct}->'reads'->>${schema.directMessages.recipientId}::text)::timestamptz < now()`,
      )
      .returning({ id: schema.directMessages.id });
    return channel.length + direct.length;
  }

  /** Names of every file mentioned somewhere in the database (attachments, avatars, pasted links…). */
  static async referencedUploadNames(): Promise<Set<string>> {
    const rows = await db.execute<{ name: string }>(sql`
      SELECT DISTINCT (regexp_matches(src, '/uploads/([A-Za-z0-9._-]+)', 'g'))[1] AS name
      FROM (
        SELECT avatar_url AS src FROM users WHERE avatar_url LIKE '%/uploads/%'
        UNION ALL SELECT icon_url FROM servers WHERE icon_url LIKE '%/uploads/%'
        UNION ALL SELECT url FROM message_attachments
        UNION ALL SELECT content FROM messages WHERE content LIKE '%/uploads/%'
        UNION ALL SELECT reply_to::text FROM messages WHERE reply_to::text LIKE '%/uploads/%'
        UNION ALL SELECT attachments::text FROM direct_messages WHERE attachments::text LIKE '%/uploads/%'
        UNION ALL SELECT content FROM direct_messages WHERE content LIKE '%/uploads/%'
        UNION ALL SELECT reply_to::text FROM direct_messages WHERE reply_to::text LIKE '%/uploads/%'
        UNION ALL SELECT attachments_snapshot::text FROM reports WHERE attachments_snapshot::text LIKE '%/uploads/%'
        UNION ALL SELECT content_snapshot FROM reports WHERE content_snapshot LIKE '%/uploads/%'
      ) AS refs
    `);
    return new Set((rows as unknown as { name: string }[]).map((r) => r.name));
  }

  /**
   * Uploaded files no longer mentioned anywhere (message deleted, account deleted…)
   * for more than 24 h. In "dry-run" mode, counts without erasing anything.
   */
  static async sweepOrphanUploads(mode: 'dry-run' | 'on'): Promise<number> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(uploadsDir, { withFileTypes: true });
    } catch {
      return 0; // No uploads folder yet
    }
    const referenced = await this.referencedUploadNames();
    const limit = Date.now() - ORPHAN_UPLOAD_GRACE_MS;
    let count = 0;
    for (const entry of entries) {
      // Only regular files named by the API (never .gitignore or a subfolder)
      if (!entry.isFile() || entry.name.startsWith('.') || !UPLOAD_NAME.test(entry.name)) continue;
      if (referenced.has(entry.name)) continue;
      const filePath = path.join(uploadsDir, entry.name);
      const stat = await fs.promises.stat(filePath).catch(() => null);
      if (!stat || stat.mtimeMs > limit) continue;
      count++;
      if (mode === 'on') await fs.promises.unlink(filePath).catch(() => {});
    }
    return count;
  }

  /** File sweep mode: MAINTENANCE_UPLOAD_SWEEP=on | dry-run | off (default: dry-run). */
  static uploadSweepMode(): 'off' | 'dry-run' | 'on' {
    const v = (process.env.MAINTENANCE_UPLOAD_SWEEP ?? 'dry-run').trim().toLowerCase();
    return v === 'on' || v === 'off' ? v : 'dry-run';
  }

  static async runAll(
    options: { uploadSweep?: 'off' | 'dry-run' | 'on' } = {},
  ): Promise<MaintenanceReport> {
    const sweepMode = options.uploadSweep ?? this.uploadSweepMode();
    const unverified = await this.purgeUnverifiedAccounts();
    const tokens = await this.purgeExpiredTokens();
    const moderation = await this.purgeOldModerationRecords();
    const arenaDailyWins = await this.purgeArenaDailyWins();
    const ephemeral = await this.purgeExpiredEphemeralMessages();
    const orphans = sweepMode === 'off' ? 0 : await this.sweepOrphanUploads(sweepMode);
    return {
      unverifiedAccounts: unverified.length,
      expiredRefreshTokens: tokens.refresh,
      expiredEmailTokens: tokens.email,
      expiredPasswordResetTokens: tokens.reset,
      oldReports: moderation.reports,
      oldAuditEntries: moderation.audit,
      oldArenaDailyWins: arenaDailyWins,
      expiredEphemeralMessages: ephemeral,
      orphanUploads: orphans,
      orphanUploadsMode: sweepMode,
    };
  }
}

let running = false;

/** Runs the purges shortly after startup, then every hour (one run at a time). */
export function startMaintenanceScheduler(log: {
  info: (o: object, msg: string) => void;
  error: (o: object, msg: string) => void;
}) {
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const report = await MaintenanceService.runAll();
      log.info({ maintenance: report }, '🧹 Purges automatiques effectuées');
    } catch (err) {
      log.error(
        { err: err instanceof Error ? err.message : String(err) },
        '🧹 Échec des purges automatiques',
      );
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, 2 * 60 * 1000);
  const every = setInterval(tick, HOUR);
  first.unref();
  every.unref();
}
