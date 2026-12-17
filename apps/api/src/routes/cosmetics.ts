import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { COSMETICS_LOOKUP_MAX, ProfileCosmeticsSchema } from '@kzzt/shared';
import { CosmeticsService } from '../services/cosmetics.service.js';
import { replyError } from '../config/publicError.js';

/** Profile skins. */
export const cosmeticsRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  app.addHook('preHandler', fastify.authenticate);

  app.get('/me', async (request) => CosmeticsService.getMine(request.user.sub));

  app.put(
    '/me',
    {
      config: { rateLimit: { max: 30, timeWindow: '10 minutes' } },
      schema: { body: ProfileCosmeticsSchema },
    },
    async (request, reply) => {
      try {
        return await CosmeticsService.save(request.user.sub, request.body);
      } catch (err) {
        return replyError(reply, err, 403);
      }
    },
  );

  app.post(
    '/lookup',
    {
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
      schema: {
        body: z.object({ userIds: z.array(z.string().uuid()).min(1).max(COSMETICS_LOOKUP_MAX) }),
      },
    },
    async (request) => ({
      cosmetics: await CosmeticsService.lookup(request.user.sub, request.body.userIds),
    }),
  );
};
