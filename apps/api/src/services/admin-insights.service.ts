import { db, schema } from '../db/index.js';
import { eq, sql } from 'drizzle-orm';
import type { AdminActivityItem, AdminActivityType, AdminFileItem } from '@kzzt/shared';
import { AccountService } from './account.service.js';
import { UserError } from '../config/publicError.js';

/**
 * Overview for the admin console: recent platform activity and uploaded files.
 * Data minimization: files in private messages are only described by their metadata.
 */
export class AdminInsightsService {
  static async getRecentActivity(limit = 60): Promise<AdminActivityItem[]> {
    const rows = await db.execute<{
      type: AdminActivityType;
      at: Date;
      actor: string | null;
      subject: string | null;
    }>(sql`
      SELECT * FROM (
        SELECT 'USER_REGISTERED' AS type, u.created_at AS at, u.username || '#' || u.discriminator AS actor,
               CASE WHEN u.email_verified THEN 'e-mail validé' ELSE 'e-mail en attente de validation' END AS subject
          FROM users u WHERE u.deleted_at IS NULL
        UNION ALL
        SELECT 'ACCOUNT_DELETED', u.deleted_at, NULL, NULL FROM users u WHERE u.deleted_at IS NOT NULL
        UNION ALL
        SELECT 'ACCOUNT_SUSPENDED', u.suspended_at, NULL,
               u.username || '#' || u.discriminator || coalesce(' — ' || u.suspension_reason, '')
          FROM users u WHERE u.suspended_at IS NOT NULL
        UNION ALL
        SELECT 'SERVER_CREATED', s.created_at, o.username || '#' || o.discriminator, s.name
          FROM servers s JOIN users o ON o.id = s.owner_id
        UNION ALL
        SELECT 'FILE_UPLOADED', a.created_at, w.username || '#' || w.discriminator, a.filename || ' (' || sv.name || ' › #' || c.name || ')'
          FROM message_attachments a
          JOIN messages m ON m.id = a.message_id
          JOIN channels c ON c.id = m.channel_id
          JOIN servers sv ON sv.id = c.server_id
          JOIN users w ON w.id = m.author_id
        UNION ALL
        SELECT 'FILE_UPLOADED', d.created_at, w.username || '#' || w.discriminator,
               jsonb_array_length(d.attachments) || ' fichier(s) en message privé'
          FROM direct_messages d JOIN users w ON w.id = d.sender_id
          WHERE jsonb_array_length(coalesce(d.attachments, '[]'::jsonb)) > 0
        UNION ALL
        SELECT 'REPORT_CREATED', r.created_at, rp.username || '#' || rp.discriminator,
               r.reason || ' → ' || coalesce(t.username || '#' || t.discriminator, 'inconnu')
          FROM reports r
          LEFT JOIN users rp ON rp.id = r.reporter_id
          LEFT JOIN users t ON t.id = r.reported_user_id
        UNION ALL
        SELECT 'SERVER_BAN', b.created_at, coalesce(m.username || '#' || m.discriminator, NULL),
               u.username || '#' || u.discriminator || ' banni de ' || s.name
          FROM server_bans b
          JOIN users u ON u.id = b.user_id
          JOIN servers s ON s.id = b.server_id
          LEFT JOIN users m ON m.id = b.banned_by
      ) events
      WHERE at IS NOT NULL
      ORDER BY at DESC
      LIMIT ${limit}
    `);
    return rows.map((r) => ({ ...r, at: new Date(r.at).toISOString() }));
  }

  static async listFiles(limit = 150): Promise<AdminFileItem[]> {
    const rows = await db.execute<{
      id: string;
      scope: 'CHANNEL' | 'DM';
      filename: string | null;
      url: string | null;
      location: string | null;
      mime_type: string | null;
      file_size: number | null;
      uploader: string | null;
      created_at: Date;
    }>(sql`
      SELECT * FROM (
        SELECT a.id, 'CHANNEL' AS scope, a.filename, a.url, sv.name || ' › #' || c.name AS location,
               a.mime_type, a.file_size, w.username || '#' || w.discriminator AS uploader, a.created_at
          FROM message_attachments a
          JOIN messages m ON m.id = a.message_id
          JOIN channels c ON c.id = m.channel_id
          JOIN servers sv ON sv.id = c.server_id
          JOIN users w ON w.id = m.author_id
        UNION ALL
        SELECT d.id, 'DM', NULL, NULL, NULL, f->>'mimeType', (f->>'fileSize')::int,
               w.username || '#' || w.discriminator, d.created_at
          FROM direct_messages d
          JOIN users w ON w.id = d.sender_id
          CROSS JOIN LATERAL jsonb_array_elements(coalesce(d.attachments, '[]'::jsonb)) f
      ) files
      ORDER BY created_at DESC
      LIMIT ${limit}
    `);
    return rows.map((r) => ({
      id: r.id,
      scope: r.scope,
      filename: r.filename,
      url: r.url,
      location: r.location,
      mimeType: r.mime_type,
      fileSize: r.file_size === null ? null : Number(r.file_size),
      uploader: r.uploader,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  /** Deletes a file uploaded in a channel (attachment + file on disk); the message text stays. */
  static async deleteChannelFile(attachmentId: string) {
    const [deleted] = await db
      .delete(schema.messageAttachments)
      .where(eq(schema.messageAttachments.id, attachmentId))
      .returning({ url: schema.messageAttachments.url });
    if (!deleted) throw new UserError('Fichier introuvable.');
    await AccountService.removeUploadedFile(deleted.url);
    return { success: true };
  }
}
