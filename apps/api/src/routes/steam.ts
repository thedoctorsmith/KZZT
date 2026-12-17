import { FastifyPluginAsync, FastifyReply } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { isSteamEnabled, SteamService } from '../services/steam.service.js';
import { createUserQuota } from '../services/user-quota.js';
import { getIO } from '../socket/index.js';
import { clearNowPlaying } from '../socket/steam.js';
import { publicMessage, UserError } from '../config/publicError.js';

// Manual library refresh: Steam limits calls for the whole app
const takeRefresh = createUserQuota(5, 60 * 60 * 1000);

/** The user's other windows reload their Steam state. */
const notifyAccountChanged = (userId: string) =>
  getIO()?.to(`user:${userId}`).emit('steam:account_changed');

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Page shown in the browser when coming back from Steam (the app updates itself through the socket). */
function resultPage(reply: FastifyReply, ok: boolean, message: string) {
  return reply.status(ok ? 200 : 400).type('text/html; charset=utf-8')
    .send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KZZT · Steam</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#141620;color:#c6c8d4;font:14px ui-monospace,monospace;padding:16px;box-sizing:border-box}
main{max-width:420px;border:1px solid #2c3144;background:#181a24;padding:28px}h1{margin:0 0 10px;font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:${ok ? '#00f59b' : '#fb7185'}}p{margin:0;line-height:1.6}</style></head>
<body><main><h1>${ok ? 'Compte Steam lié' : 'Liaison impossible'}</h1><p>${escapeHtml(message)}</p></main></body></html>`);
}

export const steamRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  const auth = { preHandler: [fastify.authenticate] };
  const enabledOnly = async (_req: unknown, reply: FastifyReply) => {
    if (!isSteamEnabled()) return reply.status(503).send({ error: 'Liaison Steam indisponible.' });
  };

  app.get('/me', auth, async (request) => SteamService.getMe(request.user.sub));

  app.post(
    '/link',
    {
      preHandler: [fastify.authenticate, enabledOnly],
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      // No body (old app version open): nothing is shared
      schema: {
        body: z
          .object({
            shareLibrary: z.boolean().default(false),
            sharePlaying: z.boolean().default(false),
          })
          .nullish(),
      },
    },
    async (request) => ({
      url: SteamService.startLink(
        request.user.sub,
        request.body ?? { shareLibrary: false, sharePlaying: false },
      ),
    }),
  );

  // Back from Steam, opened in the browser: no KZZT session here, the link token is enough
  app.get(
    '/callback',
    {
      preHandler: [enabledOnly],
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: { querystring: z.record(z.string(), z.string().max(2048)) },
    },
    async (request, reply) => {
      try {
        const userId = await SteamService.completeLink(request.query);
        clearNowPlaying(userId); // shown again on the next round if sharing is chosen
        notifyAccountChanged(userId);
        return resultPage(reply, true, 'Tu peux fermer cette page et revenir sur KZZT.');
      } catch (err) {
        if (!(err instanceof UserError)) request.log.warn({ err }, 'Liaison Steam impossible');
        return resultPage(
          reply,
          false,
          publicMessage(err, 'Steam ne répond pas. Réessaie plus tard.'),
        );
      }
    },
  );

  app.post(
    '/refresh',
    { preHandler: [fastify.authenticate, enabledOnly] },
    async (request, reply) => {
      if (!takeRefresh(request.user.sub)) {
        return reply
          .status(429)
          .send({ error: 'Trop d’actualisations : réessaie dans un moment.' });
      }
      await SteamService.syncGames(request.user.sub);
      notifyAccountChanged(request.user.sub);
      return SteamService.getMe(request.user.sub);
    },
  );

  app.patch(
    '/settings',
    {
      ...auth,
      schema: {
        body: z
          .object({ shareLibrary: z.boolean().optional(), sharePlaying: z.boolean().optional() })
          .strict(),
      },
    },
    async (request) => {
      await SteamService.updateSettings(request.user.sub, request.body);
      if (request.body.sharePlaying === false) clearNowPlaying(request.user.sub);
      notifyAccountChanged(request.user.sub);
      return SteamService.getMe(request.user.sub);
    },
  );

  app.delete('/link', auth, async (request) => {
    await SteamService.unlink(request.user.sub);
    clearNowPlaying(request.user.sub);
    notifyAccountChanged(request.user.sub);
    return SteamService.getMe(request.user.sub);
  });

  app.get(
    '/servers/:serverId/common',
    {
      preHandler: [fastify.authenticate, enabledOnly],
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { params: z.object({ serverId: z.uuid() }) },
    },
    async (request) => SteamService.getCommonGames(request.params.serverId, request.user.sub),
  );
};
