import { FastifyPluginAsync } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { ArenaBotInputSchema } from '@kzzt/shared';
import { ArenaService } from '../services/arena.service.js';

/** Bot arena: the signed-in player's bot. */
export const arenaRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  app.addHook('preHandler', fastify.authenticate);

  app.get('/bot', async (request) => ({ bot: await ArenaService.getBot(request.user.sub) }));

  app.put(
    '/bot',
    {
      config: { rateLimit: { max: 30, timeWindow: '10 minutes' } },
      schema: { body: ArenaBotInputSchema },
    },
    async (request) => ({ bot: await ArenaService.saveBot(request.user.sub, request.body) }),
  );
};
