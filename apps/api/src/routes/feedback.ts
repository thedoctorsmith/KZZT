import { FastifyPluginAsync } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { CreateFeedbackSchema } from '@kzzt/shared';
import { FeedbackService } from '../services/feedback.service.js';
import { replyError } from '../config/publicError.js';

/** App feedback (bug, idea…) sent from the help panel by a signed-in user. */
export const feedbackRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  app.addHook('preHandler', fastify.authenticate);

  app.post(
    '/',
    {
      config: { rateLimit: { max: 5, timeWindow: '10 minutes' } },
      schema: { body: CreateFeedbackSchema },
    },
    async (request, reply) => {
      try {
        await FeedbackService.create(request.user.sub, request.body);
        return reply.status(201).send({ success: true });
      } catch (err) {
        return replyError(reply, err, 400, "Impossible d'envoyer le retour.");
      }
    },
  );

  // Their own feedback and the team's replies (showing them marks them as read)
  app.get('/mine', async (request, reply) =>
    reply.send(await FeedbackService.listMine(request.user.sub)),
  );
  app.get('/unread-replies', async (request, reply) =>
    reply.send({ unread: await FeedbackService.unreadReplies(request.user.sub) }),
  );
};
