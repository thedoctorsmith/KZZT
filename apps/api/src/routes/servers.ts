import { ServerAuditService } from '../services/server-audit.service.js';
import { FastifyPluginAsync } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  CreateServerSchema,
  CreateChannelSchema,
  UpdateServerSchema,
  UpdateChannelSchema,
} from '@kzzt/shared';
import { ServerService } from '../services/server.service.js';
import { getIO } from '../socket/index.js';
import { notifyMusicChannelChanged, notifyMusicChannelDeleted } from '../socket/music.js';
import { replyError } from '../config/publicError.js';

export const serverRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Every server management route requires authentication
  app.addHook('preHandler', fastify.authenticate);

  // Create a server
  app.post(
    '/',
    {
      schema: {
        body: CreateServerSchema,
      },
    },
    async (request, reply) => {
      try {
        const server = await ServerService.createServer(request.user.sub, request.body);
        return reply.status(201).send(server);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de créer le serveur');
      }
    },
  );

  // The user's servers
  app.get('/', async (request, reply) => {
    try {
      const servers = await ServerService.getUserServers(request.user.sub);
      return reply.send({ servers });
    } catch (err) {
      return replyError(reply, err, 500, 'Erreur lors de la récupération des serveurs');
    }
  });

  // Details of one server
  app.get(
    '/:serverId',
    {
      schema: {
        params: z.object({
          serverId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const server = await ServerService.getServerById(request.params.serverId, request.user.sub);
        return reply.send(server);
      } catch (err) {
        return replyError(reply, err, 404, 'Serveur introuvable');
      }
    },
  );

  // Edit a server (OWNER only)
  app.patch(
    '/:serverId',
    {
      schema: {
        params: z.object({
          serverId: z.string().uuid(),
        }),
        body: UpdateServerSchema,
      },
    },
    async (request, reply) => {
      try {
        const server = await ServerService.updateServer(
          request.user.sub,
          request.params.serverId,
          request.body,
        );
        return reply.send(server);
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de modifier le serveur');
      }
    },
  );

  // Delete a server (OWNER only)
  app.delete(
    '/:serverId',
    {
      schema: {
        params: z.object({
          serverId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const result = await ServerService.deleteServer(request.user.sub, request.params.serverId);
        const io = getIO();
        if (io) {
          // Emit only once, to the other members (the owner already has the HTTP confirmation)
          const otherMembers = (result.memberUserIds || []).filter(
            (userId) => userId !== request.user.sub,
          );
          otherMembers.forEach((userId) => {
            io.to(`user:${userId}`).emit('server:deleted', {
              serverId: request.params.serverId,
              serverName: result.serverName,
            });
          });
        }
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de supprimer le serveur');
      }
    },
  );

  // Leave a server (non-owner members)
  app.post(
    '/:serverId/leave',
    {
      schema: {
        params: z.object({
          serverId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const result = await ServerService.leaveServer(request.user.sub, request.params.serverId);
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de quitter le serveur');
      }
    },
  );

  // Moderation: roles, kick, ban
  const memberParams = z.object({ serverId: z.string().uuid(), userId: z.string().uuid() });

  app.patch(
    '/:serverId/members/:userId/role',
    { schema: { params: memberParams, body: z.object({ role: z.enum(['ADMIN', 'MEMBER']) }) } },
    async (request, reply) => {
      try {
        const { serverId, userId } = request.params;
        return reply.send(
          await ServerService.updateMemberRole(
            request.user.sub,
            serverId,
            userId,
            request.body.role,
          ),
        );
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de modifier le rôle.');
      }
    },
  );

  app.delete(
    '/:serverId/members/:userId',
    { schema: { params: memberParams } },
    async (request, reply) => {
      try {
        const { serverId, userId } = request.params;
        return reply.send(await ServerService.kickMember(request.user.sub, serverId, userId));
      } catch (err) {
        return replyError(reply, err, 403, "Impossible d'exclure ce membre.");
      }
    },
  );

  // Server moderation log (owner and admins)
  app.get(
    '/:serverId/audit-log',
    { schema: { params: z.object({ serverId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        return reply.send(await ServerAuditService.list(request.params.serverId, request.user.sub));
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de charger le journal.');
      }
    },
  );

  app.get(
    '/:serverId/bans',
    { schema: { params: z.object({ serverId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        return reply.send(await ServerService.listBans(request.user.sub, request.params.serverId));
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de charger les bannissements.');
      }
    },
  );

  app.post(
    '/:serverId/bans',
    {
      schema: {
        params: z.object({ serverId: z.string().uuid() }),
        body: z.object({
          userId: z.string().uuid(),
          reason: z.string().max(255).optional().nullable(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const { userId, reason } = request.body;
        return reply.send(
          await ServerService.banMember(request.user.sub, request.params.serverId, userId, reason),
        );
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de bannir ce membre.');
      }
    },
  );

  app.delete(
    '/:serverId/bans/:userId',
    { schema: { params: memberParams } },
    async (request, reply) => {
      try {
        const { serverId, userId } = request.params;
        return reply.send(await ServerService.unbanMember(request.user.sub, serverId, userId));
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de lever ce bannissement.');
      }
    },
  );

  // Create a channel in a server
  app.post(
    '/:serverId/channels',
    {
      schema: {
        params: z.object({
          serverId: z.string().uuid(),
        }),
        body: CreateChannelSchema,
      },
    },
    async (request, reply) => {
      try {
        const channel = await ServerService.createChannel(
          request.user.sub,
          request.params.serverId,
          request.body,
        );
        return reply.status(201).send(channel);
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de créer le salon');
      }
    },
  );

  // Edit a channel (OWNER / ADMIN only)
  app.patch(
    '/channels/:channelId',
    {
      schema: {
        params: z.object({
          channelId: z.string().uuid(),
        }),
        body: UpdateChannelSchema,
      },
    },
    async (request, reply) => {
      try {
        const channel = await ServerService.updateChannel(
          request.user.sub,
          request.params.channelId,
          request.body,
        );
        notifyMusicChannelChanged(request.params.channelId);
        return reply.send(channel);
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de modifier le salon');
      }
    },
  );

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
        const result = await ServerService.deleteChannel(
          request.user.sub,
          request.params.channelId,
        );
        notifyMusicChannelDeleted(request.params.channelId, result.serverId);
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de supprimer le salon');
      }
    },
  );

  // Generate a short invitation link for a server
  app.post(
    '/:serverId/invites',
    {
      schema: {
        params: z.object({
          serverId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const invite = await ServerService.createInvite(request.user.sub, request.params.serverId);
        return reply.status(201).send(invite);
      } catch (err) {
        return replyError(reply, err, 400, "Impossible de générer l'invitation");
      }
    },
  );

  // Join a server through a short link or code
  app.post(
    '/join',
    {
      schema: {
        body: z.object({
          inviteCode: z.string().min(1),
        }),
      },
    },
    async (request, reply) => {
      try {
        const server = await ServerService.joinServerByInvite(
          request.user.sub,
          request.body.inviteCode,
        );
        return reply.status(200).send(server);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de rejoindre le serveur');
      }
    },
  );

  // Get the info of an invitation link
  app.get(
    '/invites/:code',
    {
      schema: {
        params: z.object({
          code: z.string().min(1),
        }),
      },
    },
    async (request, reply) => {
      try {
        const inviteInfo = await ServerService.getInvite(request.params.code, request.user?.sub);
        return reply.send(inviteInfo);
      } catch (err) {
        return replyError(reply, err, 404, 'Invitation introuvable');
      }
    },
  );
};
