import { FastifyPluginAsync } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AccountService } from '../services/account.service.js';
import { SessionService } from '../services/session.service.js';
import { replyError } from '../config/publicError.js';
import { DmPolicySchema } from '@kzzt/shared';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db/index.js';

/**
 * The user's GDPR rights over their own account.
 */
export const accountRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.addHook('preHandler', fastify.authenticate);

  // Signed-in devices; "this device" is recognised by the refresh cookie
  app.get('/sessions', async (request, reply) => {
    try {
      const current = await SessionService.sessionIdOfRefreshToken(
        request.cookies.dk_refresh_token,
      );
      return reply
        .header('Cache-Control', 'no-store')
        .send({ sessions: await SessionService.list(request.user.sub, current) });
    } catch (err) {
      return replyError(reply, err, 500, 'Impossible de lister les appareils connectés.');
    }
  });

  // Sign out one device (never another account's: the session is looked up within this account)
  app.delete(
    '/sessions/:sessionId',
    { schema: { params: z.object({ sessionId: z.string().uuid() }) } },
    async (request, reply) => {
      try {
        const closed = await SessionService.revoke(request.user.sub, {
          only: request.params.sessionId,
        });
        if (closed === 0) return reply.status(404).send({ error: 'Appareil introuvable.' });
        return reply.send({ success: true });
      } catch (err) {
        return replyError(reply, err, 500, 'Impossible de déconnecter cet appareil.');
      }
    },
  );

  // Sign out every device except this one
  app.post('/sessions/revoke-others', async (request, reply) => {
    try {
      const keep = await SessionService.sessionIdOfRefreshToken(request.cookies.dk_refresh_token);
      if (!keep) return reply.status(400).send({ error: 'Session actuelle introuvable.' });
      const closed = await SessionService.revoke(request.user.sub, { keep });
      return reply.send({ success: true, closed });
    } catch (err) {
      return replyError(reply, err, 500, 'Impossible de déconnecter les autres appareils.');
    }
  });

  // Who can start a private message with this account
  app.patch(
    '/dm-policy',
    { schema: { body: z.object({ dmPolicy: DmPolicySchema }) } },
    async (request, reply) => {
      try {
        await db
          .update(schema.users)
          .set({ dmPolicy: request.body.dmPolicy, updatedAt: new Date() })
          .where(eq(schema.users.id, request.user.sub));
        return reply.send({ dmPolicy: request.body.dmPolicy });
      } catch (err) {
        return replyError(reply, err, 500, 'Impossible d’enregistrer ce réglage.');
      }
    },
  );

  // Export all of the account's personal data (JSON)
  app.get(
    '/export',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '1 hour',
        },
      },
    },
    async (request, reply) => {
      try {
        const data = await AccountService.exportUserData(request.user.sub);
        return reply.header('Cache-Control', 'no-store').send(data);
      } catch (err) {
        return replyError(reply, err, 500, "Impossible de générer l'export de vos données.");
      }
    },
  );

  // Permanent account deletion (password + typing DELETE / SUPPRIMER)
  app.post(
    '/delete',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
      schema: {
        body: z.object({
          currentPassword: z.string().min(1, 'Mot de passe actuel requis'),
          confirmation: z.string().min(1, 'Confirmation requise'),
        }),
      },
    },
    async (request, reply) => {
      try {
        const result = await AccountService.deleteOwnAccount(
          request.user.sub,
          request.body.currentPassword,
          request.body.confirmation,
        );
        reply.clearCookie('dk_refresh_token', { path: '/' });
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de supprimer le compte.');
      }
    },
  );
};
