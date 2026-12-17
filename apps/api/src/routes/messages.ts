import { FastifyPluginAsync } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { MessageService } from '../services/message.service.js';
import { WhileAwayService } from '../services/while-away.service.js';
import { replyError } from '../config/publicError.js';

export const messageRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.addHook('preHandler', fastify.authenticate);

  // Fetch a channel's paginated history
  app.get(
    '/channels/:channelId/messages',
    {
      schema: {
        params: z.object({
          channelId: z.string().uuid(),
        }),
        querystring: z.object({
          limit: z.coerce.number().min(1).max(100).default(50),
          cursor: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const result = await MessageService.getChannelMessages(
          request.params.channelId,
          request.user.sub,
          request.query.limit,
          request.query.cursor,
        );
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de charger les messages');
      }
    },
  );

  // A channel's pinned messages
  app.get(
    '/channels/:channelId/pins',
    { schema: { params: z.object({ channelId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        return reply.send(
          await MessageService.getPinnedMessages(request.params.channelId, request.user.sub),
        );
      } catch (err) {
        return replyError(reply, err, 403, 'Messages épinglés indisponibles');
      }
    },
  );

  // Search a server's channels (de:, dans:, a: filters in the text)
  app.get(
    '/servers/:serverId/messages/search',
    {
      // Costly search (scans messages): limited to 10 per minute
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        params: z.object({ serverId: z.string().uuid() }),
        querystring: z.object({
          q: z.string().trim().min(1).max(200),
          cursor: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      try {
        return reply.send(
          await MessageService.searchServerMessages(
            request.params.serverId,
            request.user.sub,
            request.query.q,
            request.query.cursor,
          ),
        );
      } catch (err) {
        return replyError(reply, err, 403, 'Recherche indisponible');
      }
    },
  );

  // Unread channels across all of the user's servers
  app.get('/channels/unread', async (request, reply) => {
    return reply.send(await WhileAwayService.unreadChannels(request.user.sub));
  });

  // "Pendant ton absence": summary since the last visit to the channel (records the visit)
  app.get(
    '/channels/:channelId/while-away',
    { schema: { params: z.object({ channelId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        return reply.send(
          await WhileAwayService.summarize(request.params.channelId, request.user.sub),
        );
      } catch (err) {
        return replyError(reply, err, 403, 'Résumé indisponible');
      }
    },
  );

  // Channel still on screen: the visit moves forward (the absence will count from now)
  app.put(
    '/channels/:channelId/visit',
    { schema: { params: z.object({ channelId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        await WhileAwayService.recordVisit(request.params.channelId, request.user.sub);
        return reply.status(204).send();
      } catch (err) {
        return replyError(reply, err, 403, 'Visite non enregistrée');
      }
    },
  );

  // Delete a message
  app.delete(
    '/messages/:messageId',
    {
      schema: {
        params: z.object({
          messageId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const result = await MessageService.deleteMessage(
          request.params.messageId,
          request.user.sub,
        );
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 403, 'Impossible de supprimer le message');
      }
    },
  );

  // Fetch a poll's voters
  app.get(
    '/messages/:messageId/poll/voters',
    {
      schema: {
        params: z.object({
          messageId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      try {
        const result = await MessageService.getPollVoters(
          request.params.messageId,
          request.user.sub,
        );
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 404, 'Sondage introuvable');
      }
    },
  );
};
