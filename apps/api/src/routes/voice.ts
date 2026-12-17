import { FastifyPluginAsync } from 'fastify';
import { env } from '../config/env.js';
import { createUserQuota } from '../services/user-quota.js';

/**
 * Network configuration for voice calls (ICE servers) handed to the browser before each call.
 *
 * In production, temporary Cloudflare relay (TURN) credentials are generated on demand:
 * the Cloudflare API token never leaves the server, and the browser is told to go ONLY
 * through the relay (iceTransportPolicy "relay"): participants do not see each other's IP address.
 * Without a configured relay (development), direct connection with Cloudflare's free STUN.
 */

/**
 * Credential lifetime: the app requests new ones past 12 h, so a call started just before
 * still has at least 12 h of relay. Shorter = a banned account loses the relay sooner.
 */
const CREDENTIAL_TTL_SECONDS = 24 * 60 * 60;

// Per account (the per-IP limit is not enough): the Cloudflare relay is billed by volume
const takeTurnCredentials = createUserQuota(20, 60 * 60 * 1000);

interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const STUN_ONLY: IceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];

/** Browsers block port 53: these addresses would only slow down call setup. */
function withoutPort53(server: IceServer): IceServer {
  const urls = (Array.isArray(server.urls) ? server.urls : [server.urls]).filter(
    (u) => !/:53(\?|$)/.test(u),
  );
  return { ...server, urls };
}

async function generateTurnServers(): Promise<IceServer[]> {
  const res = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.CLOUDFLARE_TURN_KEY_ID!)}/credentials/generate-ice-servers`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.CLOUDFLARE_TURN_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ttl: CREDENTIAL_TTL_SECONDS }),
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!res.ok) throw new Error(`Cloudflare TURN : HTTP ${res.status}`);
  const data = (await res.json()) as { iceServers?: IceServer | IceServer[] };
  const servers = Array.isArray(data.iceServers)
    ? data.iceServers
    : data.iceServers
      ? [data.iceServers]
      : [];
  const cleaned = servers.map(withoutPort53).filter((s) => (s.urls as string[]).length > 0);
  if (!cleaned.some((s) => s.username && s.credential))
    throw new Error('Cloudflare TURN : réponse sans identifiants');
  return cleaned;
}

export const voiceRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get(
    '/ice-servers',
    { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      if (!env.CLOUDFLARE_TURN_KEY_ID || !env.CLOUDFLARE_TURN_API_TOKEN) {
        return { iceServers: STUN_ONLY, iceTransportPolicy: 'all', relay: false };
      }
      if (!takeTurnCredentials(request.user.sub)) {
        return reply.status(429).send({ error: 'Trop de demandes : réessayez dans un moment.' });
      }
      try {
        const iceServers = await generateTurnServers();
        return {
          iceServers,
          iceTransportPolicy: 'relay',
          relay: true,
          ttlSeconds: CREDENTIAL_TTL_SECONDS,
        };
      } catch (err) {
        // Relay unavailable: the call must still work, over a direct connection (IPs visible) rather than not at all
        request.log.error(
          { err: err instanceof Error ? err.message : String(err) },
          'Relais vocal indisponible',
        );
        return { iceServers: STUN_ONLY, iceTransportPolicy: 'all', relay: false };
      }
    },
  );
};
