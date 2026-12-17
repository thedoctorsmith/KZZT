import { FastifyPluginAsync } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { eq, and, sql, desc, count, isNull } from 'drizzle-orm';
import { AccountService } from '../services/account.service.js';
import { ReportService } from '../services/report.service.js';
import { FeedbackService } from '../services/feedback.service.js';
import { ModerationService } from '../services/moderation.service.js';
import { TwoFactorService } from '../services/two-factor.service.js';
import { getActiveSuspension } from '../services/auth.service.js';
import { AuditService } from '../services/audit.service.js';
import { AdminInsightsService } from '../services/admin-insights.service.js';
import { MaintenanceService } from '../services/maintenance.service.js';
import { InvitePolicyService } from '../services/invite-policy.service.js';
import { db, schema } from '../db/index.js';
import { redis } from '../redis/index.js';
import { getIO, getAllPresences } from '../socket/index.js';
import fs from 'fs';
import path from 'path';
import {
  FEEDBACK_REPLY_MAX_LENGTH,
  KeyboardSoundProfileInputSchema,
  REGISTRATION_MODES,
} from '@kzzt/shared';
import { KeyboardSoundService, PlatformOwnerService } from '../services/keyboard-sound.service.js';
import { fileURLToPath } from 'url';

const uploadsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../uploads');
import type {
  AdminTelemetry,
  AdminUserItem,
  AdminServerItem,
  AdminChannelItem,
  AdminRegistrationSettings,
  AdminUserDetail,
  InviteOrigin,
  ReportReason,
  ReportStatus,
} from '@kzzt/shared';
import { UserError, replyError } from '../config/publicError.js';

export const adminRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // 1. Authentification requise
  app.addHook('preHandler', fastify.authenticate);

  // Strict access control: administrator only
  app.addHook('preHandler', async (request, reply) => {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, request.user.sub),
    });

    // Only the `is_admin` flag in the database counts (never an email address, which the user can change)
    if (!user || !user.isAdmin) {
      return reply.status(403).send({
        error: "Accès restreint // Console réservée à l'administrateur du réseau KZZT.",
      });
    }

    // Two-factor authentication is mandatory for the console (the most sensitive account on the platform)
    if (!user.twoFactorEnabledAt) {
      return reply.status(403).send({
        code: 'TWO_FACTOR_REQUIRED',
        error:
          "Activez la double authentification sur votre compte pour accéder à la console d'administration.",
      });
    }
  });

  // Admin log: every successful mutating action is recorded automatically.
  // The target is described BEFORE the action (after a deletion, its name would no longer exist).
  const auditTargets = new WeakMap<
    object,
    Awaited<ReturnType<typeof AuditService.describeTarget>>
  >();
  app.addHook('preHandler', async (request) => {
    if (request.method === 'GET') return;
    auditTargets.set(
      request,
      await AuditService.describeTarget(request.params as Record<string, string>),
    );
  });
  app.addHook('onResponse', async (request, reply) => {
    if (request.method === 'GET' || reply.statusCode >= 400 || !request.user) return;
    const target = auditTargets.get(request);
    if (!target) return; // request refused before the access check
    try {
      // Route relative to the console ("/users/:userId/suspend"), like the ADMIN_ACTION_LABELS labels
      const route = (request.routeOptions.url ?? '').replace(/^\/api\/admin/, '');
      await AuditService.log(request.user.sub, `${request.method} ${route}`, target, request.body);
    } catch (err) {
      request.log.error({ err }, "Échec de l'écriture du journal d'administration");
    }
  });

  // Recent platform activity and uploaded files
  app.get('/activity', async (_request, reply) =>
    reply.send(await AdminInsightsService.getRecentActivity(60)),
  );
  app.get('/files', async (_request, reply) =>
    reply.send(await AdminInsightsService.listFiles(150)),
  );
  app.delete(
    '/files/:attachmentId',
    { schema: { params: z.object({ attachmentId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        return reply.send(
          await AdminInsightsService.deleteChannelFile(request.params.attachmentId),
        );
      } catch (err) {
        return replyError(reply, err, 404, 'Fichier introuvable');
      }
    },
  );

  // App feedback sent from the help panel
  app.get(
    '/feedback',
    {
      schema: {
        querystring: z.object({ status: z.enum(['OPEN', 'DONE', 'ALL']).default('OPEN') }),
      },
    },
    async (request, reply) => reply.send(await FeedbackService.list(request.query.status)),
  );
  app.get('/feedback/open-count', async (_request, reply) =>
    reply.send({ count: await FeedbackService.countOpen() }),
  );
  app.patch(
    '/feedback/:feedbackId',
    {
      schema: {
        params: z.object({ feedbackId: z.string().uuid() }),
        body: z.union([
          z.object({ status: z.enum(['OPEN', 'DONE']) }),
          z.object({ reply: z.string().trim().min(1).max(FEEDBACK_REPLY_MAX_LENGTH) }),
        ]),
      },
    },
    async (request, reply) => {
      const body = request.body;
      const ok =
        'reply' in body
          ? await FeedbackService.reply(request.user.sub, request.params.feedbackId, body.reply)
          : await FeedbackService.setStatus(
              request.user.sub,
              request.params.feedbackId,
              body.status,
            );
      if (!ok) return reply.status(404).send({ error: 'Retour introuvable' });
      return reply.send({ success: true });
    },
  );

  // Number of open reports (shield badge in the server bar)
  app.get('/reports/open-count', async (_request, reply) =>
    reply.send({ count: await ReportService.countOpen() }),
  );

  // Log viewable in the console
  app.get('/audit-log', async (_request, reply) => {
    return reply.send(await AuditService.list(200));
  });

  // A user's full email address (masked by default): every lookup is logged
  app.get(
    '/users/:userId/email',
    { schema: { params: z.object({ userId: z.string().uuid() }) } },
    async (request, reply) => {
      const target = await db.query.users.findFirst({
        where: eq(schema.users.id, request.params.userId),
        columns: { email: true, username: true, discriminator: true },
      });
      if (!target) return reply.status(404).send({ error: 'Utilisateur introuvable' });
      await AuditService.log(
        request.user.sub,
        'GET /users/:userId/email',
        {
          targetType: 'USER',
          targetId: request.params.userId,
          targetLabel: `${target.username}#${target.discriminator}`,
        },
        null,
      );
      return reply.header('Cache-Control', 'no-store').send({ email: target.email });
    },
  );

  // Telemetry & overall network state (real values, computed on demand)
  app.get('/telemetry', async (_request, reply) => {
    try {
      // Real database check, with its latency
      let dbStatus = 'ok';
      let dbLatencyMs: number | null = null;
      try {
        const t0 = performance.now();
        await db.execute(sql`SELECT 1`);
        dbLatencyMs = Math.round((performance.now() - t0) * 10) / 10;
      } catch {
        dbStatus = 'error';
      }

      const [counts] = await db.execute<Record<string, string | number>>(sql`
        SELECT
          (SELECT count(*) FROM users WHERE deleted_at IS NULL) AS users_total,
          (SELECT count(*) FROM users WHERE deleted_at IS NULL AND email_verified) AS users_verified,
          (SELECT count(*) FROM users WHERE deleted_at IS NULL AND created_at > now() - interval '24 hours') AS users_24h,
          (SELECT count(*) FROM users WHERE deleted_at IS NULL AND created_at > now() - interval '7 days') AS users_7d,
          (SELECT count(*) FROM users WHERE deleted_at IS NULL AND suspended_at IS NOT NULL
             AND (suspended_until IS NULL OR suspended_until > now())) AS users_suspended,
          (SELECT count(*) FROM servers) AS servers_total,
          (SELECT count(*) FROM servers WHERE created_at > now() - interval '7 days') AS servers_7d,
          (SELECT count(*) FROM channels) AS channels_total,
          (SELECT count(*) FROM channels WHERE type = 'TEXT') AS channels_text,
          (SELECT count(*) FROM channels WHERE type = 'VOICE') AS channels_voice,
          (SELECT count(*) FROM messages) AS messages_total,
          (SELECT count(*) FROM messages WHERE created_at > now() - interval '24 hours') AS messages_24h,
          (SELECT count(*) FROM direct_messages) AS dms_total,
          (SELECT count(*) FROM direct_messages WHERE created_at > now() - interval '24 hours') AS dms_24h,
          (SELECT count(*) FROM message_attachments)
            + (SELECT coalesce(sum(jsonb_array_length(coalesce(attachments, '[]'::jsonb))), 0) FROM direct_messages) AS files_count,
          (SELECT count(*) FROM server_invites) AS invites_total,
          (SELECT count(*) FROM server_invites
             WHERE (expires_at IS NULL OR expires_at > now())
               AND (coalesce(max_uses, 0) = 0 OR uses < max_uses)) AS invites_active,
          (SELECT count(*) FROM reports WHERE status = 'OPEN') AS reports_open
      `);
      const n = (key: string) => Number(counts?.[key] ?? 0);

      // Actual size of the uploads folder
      let diskBytes = 0;
      try {
        for (const file of await fs.promises.readdir(uploadsDir)) {
          if (file.startsWith('.')) continue;
          diskBytes += (await fs.promises.stat(path.join(uploadsDir, file))).size;
        }
      } catch {}

      const memory = process.memoryUsage();
      const telemetry: AdminTelemetry = {
        users: {
          total: n('users_total'),
          verified: n('users_verified'),
          unverified: n('users_total') - n('users_verified'),
          new24h: n('users_24h'),
          new7d: n('users_7d'),
          suspended: n('users_suspended'),
          online: Object.keys(getAllPresences()).length,
        },
        servers: { total: n('servers_total'), new7d: n('servers_7d') },
        channels: {
          total: n('channels_total'),
          text: n('channels_text'),
          voice: n('channels_voice'),
        },
        messages: { total: n('messages_total'), last24h: n('messages_24h') },
        directMessages: { total: n('dms_total'), last24h: n('dms_24h') },
        files: { count: n('files_count'), diskMB: Math.round((diskBytes / 1024 / 1024) * 10) / 10 },
        invites: { total: n('invites_total'), active: n('invites_active') },
        reports: { open: n('reports_open') },
        system: {
          uptimeSeconds: Math.floor(process.uptime()),
          connectedSockets: getIO()?.engine.clientsCount ?? 0,
          memoryHeapUsedMB: Math.round((memory.heapUsed / 1024 / 1024) * 10) / 10,
          memoryRssMB: Math.round((memory.rss / 1024 / 1024) * 10) / 10,
          dbStatus,
          dbLatencyMs,
          redisStatus: redis.status === 'ready' ? 'ok' : redis.status || 'offline',
        },
      };

      return reply.send(telemetry);
    } catch (err) {
      return replyError(reply, err, 500, 'Erreur lors du calcul de la télémétrie');
    }
  });

  // Full list of users with metrics
  // Accounts with metrics (used by the list and by an account's card)
  async function listAdminUsers(): Promise<AdminUserItem[]> {
    const allUsers = await db.query.users.findMany({
      where: isNull(schema.users.deletedAt),
      orderBy: [desc(schema.users.createdAt)],
    });

    // Servers and messages per user: two grouped queries (instead of two per account)
    const membershipRows = await db
      .select({ userId: schema.serverMembers.userId, count: count() })
      .from(schema.serverMembers)
      .groupBy(schema.serverMembers.userId);
    const messageRows = await db
      .select({ userId: schema.messages.authorId, count: count() })
      .from(schema.messages)
      .groupBy(schema.messages.authorId);
    const serversByUser = new Map(membershipRows.map((r) => [r.userId, Number(r.count)]));
    const messagesByUser = new Map(messageRows.map((r) => [r.userId, Number(r.count)]));
    const usersById = new Map(allUsers.map((u) => [u.id, u]));
    const quotas = await InvitePolicyService.getQuotas(allUsers);

    const usersWithStats: AdminUserItem[] = allUsers.map((u) => {
      return {
        id: u.id,
        username: u.username,
        discriminator: u.discriminator || '0001',
        emailMasked: AuditService.maskEmail(u.email),
        twoFactorEnabled: Boolean(u.twoFactorEnabledAt),
        avatarUrl: u.avatarUrl,
        emailVerified: u.emailVerified,
        isAdmin: Boolean(u.isAdmin),
        createdAt: u.createdAt.toISOString(),
        serverCount: serversByUser.get(u.id) ?? 0,
        messageCount: messagesByUser.get(u.id) ?? 0,
        suspension: getActiveSuspension(u)
          ? {
              suspendedAt: u.suspendedAt!.toISOString(),
              suspendedUntil: u.suspendedUntil ? u.suspendedUntil.toISOString() : null,
              reason: u.suspensionReason,
            }
          : null,
        invitedBy: (() => {
          const inviter = u.invitedById ? usersById.get(u.invitedById) : undefined;
          return inviter
            ? { id: inviter.id, username: inviter.username, discriminator: inviter.discriminator }
            : null;
        })(),
        invitedVia: (u.invitedVia as InviteOrigin | null) ?? null,
        inviteQuota: quotas.get(u.id)!,
      };
    });

    return usersWithStats;
  }

  app.get('/users', async (_request, reply) => {
    try {
      return reply.send(await listAdminUsers());
    } catch (err) {
      return replyError(reply, err, 500, 'Impossible de récupérer les utilisateurs');
    }
  });

  // Account card: servers, invited people, reports against it (never DM content)
  app.get(
    '/users/:userId',
    { schema: { params: z.object({ userId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        const { userId } = request.params;
        const item = (await listAdminUsers()).find((u) => u.id === userId);
        if (!item) return reply.status(404).send({ error: 'Utilisateur introuvable' });

        const servers = await db
          .select({
            id: schema.servers.id,
            name: schema.servers.name,
            ownerId: schema.servers.ownerId,
            role: schema.serverMembers.role,
          })
          .from(schema.serverMembers)
          .innerJoin(schema.servers, eq(schema.servers.id, schema.serverMembers.serverId))
          .where(eq(schema.serverMembers.userId, userId))
          .orderBy(schema.servers.name);
        const invited = await db
          .select({
            id: schema.users.id,
            username: schema.users.username,
            discriminator: schema.users.discriminator,
            via: schema.users.invitedVia,
            createdAt: schema.users.createdAt,
          })
          .from(schema.users)
          .where(and(eq(schema.users.invitedById, userId), isNull(schema.users.deletedAt)))
          .orderBy(desc(schema.users.createdAt))
          .limit(100);
        const against = await db
          .select({
            id: schema.reports.id,
            reason: schema.reports.reason,
            status: schema.reports.status,
            targetType: schema.reports.targetType,
            createdAt: schema.reports.createdAt,
          })
          .from(schema.reports)
          .where(eq(schema.reports.reportedUserId, userId))
          .orderBy(desc(schema.reports.createdAt))
          .limit(50);
        const [filed] = await db
          .select({ n: count() })
          .from(schema.reports)
          .where(eq(schema.reports.reporterId, userId));
        const [dms] = await db
          .select({ n: count() })
          .from(schema.directMessages)
          .where(eq(schema.directMessages.senderId, userId));

        const detail: AdminUserDetail = {
          user: item,
          servers: servers.map((s) => ({
            id: s.id,
            name: s.name,
            role: s.ownerId === userId ? 'OWNER' : s.role,
          })),
          invitedUsers: invited.map((u) => ({
            id: u.id,
            username: u.username,
            discriminator: u.discriminator,
            via: (u.via as InviteOrigin | null) ?? null,
            createdAt: u.createdAt.toISOString(),
          })),
          reportsAgainst: against.map((r) => ({
            id: r.id,
            reason: r.reason as ReportReason,
            status: r.status as ReportStatus,
            targetType: r.targetType,
            createdAt: r.createdAt.toISOString(),
          })),
          reportsFiled: Number(filed?.n ?? 0),
          directMessagesSent: Number(dms?.n ?? 0),
        };
        return reply.send(detail);
      } catch (err) {
        return replyError(reply, err, 500, 'Impossible de charger la fiche');
      }
    },
  );

  // Reset a member's invitation limit (only later sign-ups count)
  app.post(
    '/users/:userId/reset-invite-quota',
    { schema: { params: z.object({ userId: z.string().uuid() }) } },
    async (request, reply) => {
      const ok = await InvitePolicyService.resetQuota(request.params.userId);
      if (!ok) return reply.status(404).send({ error: 'Utilisateur introuvable' });
      return reply.send({ success: true });
    },
  );

  // Registration: open to all, invite-only or closed (master code only), and the 24 h cap
  const registrationSettings = async (): Promise<AdminRegistrationSettings> => ({
    mode: await InvitePolicyService.getMode(),
    dailyCap: await InvitePolicyService.getDailyCap(),
    last24h: await InvitePolicyService.countLast24h(),
  });
  app.get('/settings/registrations', async (_request, reply) =>
    reply.send(await registrationSettings()),
  );
  app.put(
    '/settings/registrations',
    {
      schema: {
        body: z.object({
          mode: z.enum(REGISTRATION_MODES).optional(),
          dailyCap: z.number().int().min(1).max(100_000).optional(),
        }),
      },
    },
    async (request, reply) => {
      const { mode, dailyCap } = request.body;
      if (mode) await InvitePolicyService.setMode(mode, request.user.sub);
      if (dailyCap !== undefined) await InvitePolicyService.setDailyCap(dailyCap, request.user.sub);
      return reply.send(await registrationSettings());
    },
  );

  // Delete a user
  app.delete(
    '/users/:userId',
    {
      schema: {
        params: z.object({
          userId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        if (request.params.userId === request.user.sub) {
          return reply
            .status(400)
            .send({ error: "Impossible de supprimer votre propre compte d'administrateur." });
        }

        const targetUser = await db.query.users.findFirst({
          where: eq(schema.users.id, request.params.userId),
        });

        if (!targetUser || targetUser.deletedAt) {
          return reply.status(404).send({ error: 'Utilisateur introuvable' });
        }

        // Same procedure as a deletion by the user: servers transferred, channel messages
        // anonymized, DMs and files erased (an SQL cascade delete would also destroy the
        // servers they own, with the other members' messages).
        await AccountService.deleteAccount(request.params.userId);

        return reply.send({
          success: true,
          message: `Utilisateur ${targetUser.username} supprimé avec succès.`,
        });
      } catch (err) {
        return replyError(reply, err, 500, 'Erreur lors de la suppression');
      }
    },
  );

  // List every server with metrics
  app.get('/servers', async (_request, reply) => {
    try {
      const allServers = await db.query.servers.findMany({
        orderBy: [desc(schema.servers.createdAt)],
        with: {
          owner: {
            columns: {
              id: true,
              username: true,
              email: true,
            },
          },
        },
      });

      const serversWithStats: AdminServerItem[] = await Promise.all(
        allServers.map(async (s) => {
          const [members] = await db
            .select({ count: count() })
            .from(schema.serverMembers)
            .where(eq(schema.serverMembers.serverId, s.id));

          const [channelList] = await db
            .select({ count: count() })
            .from(schema.channels)
            .where(eq(schema.channels.serverId, s.id));

          const [msgCount] = await db
            .select({ count: count() })
            .from(schema.messages)
            .innerJoin(schema.channels, eq(schema.messages.channelId, schema.channels.id))
            .where(eq(schema.channels.serverId, s.id));

          return {
            id: s.id,
            name: s.name,
            description: s.description,
            iconUrl: s.iconUrl,
            owner: {
              id: s.owner.id,
              username: s.owner.username,
              emailMasked: AuditService.maskEmail(s.owner.email),
            },
            memberCount: Number(members?.count || 0),
            channelCount: Number(channelList?.count || 0),
            messageCount: Number(msgCount?.count || 0),
            createdAt: s.createdAt.toISOString(),
          };
        }),
      );

      return reply.send(serversWithStats);
    } catch (err) {
      return replyError(reply, err, 500, 'Impossible de récupérer les serveurs');
    }
  });

  // Delete a server
  app.delete(
    '/servers/:serverId',
    {
      schema: {
        params: z.object({
          serverId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const server = await db.query.servers.findFirst({
          where: eq(schema.servers.id, request.params.serverId),
        });

        if (!server) {
          return reply.status(404).send({ error: 'Serveur introuvable' });
        }

        await db.delete(schema.servers).where(eq(schema.servers.id, request.params.serverId));

        return reply.send({
          success: true,
          message: `Serveur ${server.name} supprimé avec succès.`,
        });
      } catch (err) {
        return replyError(reply, err, 500, 'Erreur lors de la suppression du serveur');
      }
    },
  );

  // List channels
  app.get('/channels', async (_request, reply) => {
    try {
      const allChannels = await db.query.channels.findMany({
        orderBy: [desc(schema.channels.createdAt)],
        with: {
          server: {
            columns: {
              name: true,
            },
          },
        },
      });

      const channelsWithStats: AdminChannelItem[] = await Promise.all(
        allChannels.map(async (c) => {
          const [msgCount] = await db
            .select({ count: count() })
            .from(schema.messages)
            .where(eq(schema.messages.channelId, c.id));

          return {
            id: c.id,
            serverId: c.serverId,
            serverName: c.server?.name || 'Inconnu',
            name: c.name,
            type: c.type as 'TEXT' | 'VOICE',
            messageCount: Number(msgCount?.count || 0),
            createdAt: c.createdAt.toISOString(),
          };
        }),
      );

      return reply.send(channelsWithStats);
    } catch (err) {
      return replyError(reply, err, 500, 'Impossible de récupérer les salons');
    }
  });

  // Delete a channel
  app.delete(
    '/channels/:channelId',
    {
      schema: {
        params: z.object({
          channelId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const channel = await db.query.channels.findFirst({
          where: eq(schema.channels.id, request.params.channelId),
        });

        if (!channel) {
          return reply.status(404).send({ error: 'Salon introuvable' });
        }

        await db.delete(schema.channels).where(eq(schema.channels.id, request.params.channelId));

        return reply.send({ success: true, message: `Salon #${channel.name} supprimé.` });
      } catch (err) {
        return replyError(reply, err, 500, 'Erreur lors de la suppression');
      }
    },
  );

  // Purge every message in a channel ("Vider le salon")
  app.post(
    '/channels/:channelId/purge',
    {
      schema: {
        params: z.object({
          channelId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const channel = await db.query.channels.findFirst({
          where: eq(schema.channels.id, request.params.channelId),
        });

        if (!channel) {
          return reply.status(404).send({ error: 'Salon introuvable' });
        }

        // Attached files collected before the deletion (rows cascade, files on disk do not)
        const files = await db
          .select({ url: schema.messageAttachments.url })
          .from(schema.messageAttachments)
          .innerJoin(schema.messages, eq(schema.messageAttachments.messageId, schema.messages.id))
          .where(eq(schema.messages.channelId, request.params.channelId));
        await db
          .delete(schema.messages)
          .where(eq(schema.messages.channelId, request.params.channelId));
        await Promise.all(files.map((f) => AccountService.removeUploadedFile(f.url)));

        return reply.send({
          success: true,
          message: `Tous les messages du salon #${channel.name} ont été purgés.`,
        });
      } catch (err) {
        return replyError(reply, err, 500, 'Erreur lors de la purge');
      }
    },
  );

  // Erase all of an account's messages (channels and sent private messages, with their files)
  app.post(
    '/users/:userId/purge-messages',
    { schema: { params: z.object({ userId: z.string().uuid() }) } },
    async (request, reply) => {
      if (request.params.userId === request.user.sub) {
        return reply.status(400).send({ error: 'Action impossible sur votre propre compte.' });
      }
      return reply.send(await AccountService.purgeMessages(request.params.userId));
    },
  );

  // Reset an account's two-factor authentication (phone and backup codes lost)
  app.post(
    '/users/:userId/reset-2fa',
    { schema: { params: z.object({ userId: z.string().uuid() }) } },
    async (request, reply) => {
      if (request.params.userId === request.user.sub) {
        return reply.status(400).send({
          error: 'Utilisez vos réglages pour gérer votre propre double authentification.',
        });
      }
      try {
        return reply.send(await TwoFactorService.adminReset(request.params.userId));
      } catch (err) {
        return replyError(
          reply,
          err,
          400,
          'Impossible de réinitialiser la double authentification',
        );
      }
    },
  );

  // Account suspension (sign-in impossible, sessions cut) and lifting it
  app.post(
    '/users/:userId/suspend',
    {
      schema: {
        params: z.object({ userId: z.string().uuid() }),
        body: z.object({
          reason: z.string().max(255).optional().nullable(),
          durationDays: z
            .union([z.literal(1), z.literal(7), z.literal(30)])
            .optional()
            .nullable(),
          reportId: z.string().uuid().optional().nullable(),
        }),
      },
    },
    async (request, reply) => {
      try {
        return reply.send(
          await ModerationService.suspendUser(
            request.user.sub,
            request.params.userId,
            request.body,
          ),
        );
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de suspendre ce compte');
      }
    },
  );

  app.post(
    '/users/:userId/unsuspend',
    { schema: { params: z.object({ userId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        return reply.send(await ModerationService.unsuspendUser(request.params.userId));
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de lever la suspension');
      }
    },
  );

  // Reports: list, status change, deletion of the reported content
  app.get(
    '/reports',
    {
      schema: {
        querystring: z.object({
          status: z.enum(['OPEN', 'RESOLVED', 'DISMISSED', 'ALL']).default('OPEN'),
        }),
      },
    },
    async (request, reply) => {
      try {
        return reply.send(await ReportService.listReports(request.query.status));
      } catch (err) {
        return replyError(reply, err, 500, 'Impossible de charger les signalements');
      }
    },
  );

  app.patch(
    '/reports/:reportId',
    {
      schema: {
        params: z.object({ reportId: z.string().uuid() }),
        body: z.object({
          status: z.enum(['OPEN', 'RESOLVED', 'DISMISSED']),
          note: z.string().max(1000).optional().nullable(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const { status, note } = request.body;
        return reply.send(
          await ReportService.updateStatus(request.user.sub, request.params.reportId, status, note),
        );
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de mettre à jour le signalement');
      }
    },
  );

  app.post(
    '/reports/:reportId/remove-content',
    {
      schema: {
        params: z.object({ reportId: z.string().uuid() }),
        body: z.object({ note: z.string().max(1000).optional().nullable() }).optional(),
      },
    },
    async (request, reply) => {
      try {
        return reply.send(
          await ReportService.removeReportedContent(
            request.user.sub,
            request.params.reportId,
            request.body?.note,
          ),
        );
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de supprimer le contenu signalé');
      }
    },
  );

  // Clean up expired unverified accounts (> 24 hours), also done automatically every hour
  app.post('/cleanup-unverified', async (_request, reply) => {
    try {
      const deleted = await MaintenanceService.purgeUnverifiedAccounts();

      return reply.send({
        success: true,
        count: deleted.length,
        message: `${deleted.length} compte(s) non vérifié(s) périmé(s) supprimé(s).`,
      });
    } catch (err) {
      return replyError(reply, err, 500, 'Erreur lors du nettoyage');
    }
  });

  // ---------- Sound studio: platform owner only (not the other admins) ----------
  const ownerOnly = async (userId: string) => {
    if (!(await PlatformOwnerService.isOwner(userId))) {
      throw new UserError('Atelier sonore réservé au propriétaire de KZZT.', 403);
    }
  };
  app.get('/keyboard-sounds/access', async (request) => ({
    isOwner: await PlatformOwnerService.isOwner(request.user.sub),
  }));

  app.post(
    '/keyboard-sounds',
    { schema: { body: KeyboardSoundProfileInputSchema } },
    async (request, reply) => {
      try {
        await ownerOnly(request.user.sub);
        return reply
          .status(201)
          .send(
            await KeyboardSoundService.create(
              request.user.sub,
              request.body.name,
              request.body.params,
            ),
          );
      } catch (err) {
        return replyError(reply, err, 400);
      }
    },
  );

  app.patch(
    '/keyboard-sounds/:soundId',
    {
      schema: {
        params: z.object({ soundId: z.string().uuid() }),
        body: KeyboardSoundProfileInputSchema,
      },
    },
    async (request, reply) => {
      try {
        await ownerOnly(request.user.sub);
        return await KeyboardSoundService.update(
          request.params.soundId,
          request.body.name,
          request.body.params,
        );
      } catch (err) {
        return replyError(reply, err, 400);
      }
    },
  );

  app.delete(
    '/keyboard-sounds/:soundId',
    { schema: { params: z.object({ soundId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        await ownerOnly(request.user.sub);
        await KeyboardSoundService.remove(request.params.soundId);
        return { success: true };
      } catch (err) {
        return replyError(reply, err, 400);
      }
    },
  );
};
