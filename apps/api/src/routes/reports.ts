import { FastifyPluginAsync } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { CreateReportSchema } from '@kzzt/shared';
import { ReportService } from '../services/report.service.js';
import { replyError } from '../config/publicError.js';

/**
 * Any signed-in user reporting a message or a user.
 */
export const reportRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.addHook('preHandler', fastify.authenticate);

  app.post(
    '/',
    {
      config: { rateLimit: { max: 10, timeWindow: '10 minutes' } },
      schema: { body: CreateReportSchema },
    },
    async (request, reply) => {
      try {
        return reply
          .status(201)
          .send(await ReportService.createReport(request.user.sub, request.body));
      } catch (err) {
        return replyError(reply, err, 400, "Impossible d'envoyer le signalement.");
      }
    },
  );
};
