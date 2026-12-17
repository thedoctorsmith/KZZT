import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { GifSearchResult } from '@kzzt/shared';
import { env } from '../config/env.js';
import { createUserQuota } from '../services/user-quota.js';

/**
 * GIPHY proxy: the API key stays on the server (GIPHY_API_KEY variable) instead of being
 * readable in the app's code. The browser no longer contacts api.giphy.com, only the images.
 */

const GIPHY_API = 'https://api.giphy.com/v1/gifs';
const RESULT_LIMIT = 24;

// In-memory cache: the free GIPHY key is limited to 100 calls per hour, shared by all of KZZT.
// A result lasts 1 hour; once stale, it is still served if GIPHY refuses (quota reached, outage).
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_SIZE = 1000;
const cache = new Map<string, { data: GifSearchResult[]; expiresAt: number }>();

function getCached(key: string): { data: GifSearchResult[]; fresh: boolean } | null {
  const item = cache.get(key);
  if (!item) return null;
  return { data: item.data, fresh: Date.now() <= item.expiresAt };
}

function setCached(key: string, data: GifSearchResult[]): void {
  cache.delete(key); // moved to the end of the list: frequent searches stay cached
  if (cache.size >= MAX_CACHE_SIZE) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Each account's share of the shared GIPHY quota: a single account cannot use it up for everyone
const takeGiphyCall = createUserQuota(15, 60 * 60 * 1000);

class GiphyQuotaError extends Error {}

// Only images served over HTTPS by GIPHY are returned to the app.
function giphyMediaUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      (url.hostname === 'giphy.com' || url.hostname.endsWith('.giphy.com'))
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

async function fetchGiphy(path: 'trending' | 'search', query?: string): Promise<GifSearchResult[]> {
  const params = new URLSearchParams({
    api_key: env.GIPHY_API_KEY!,
    limit: String(RESULT_LIMIT),
    rating: 'g',
  });
  if (query) params.set('q', query);

  const res = await fetch(`${GIPHY_API}/${path}?${params}`, { signal: AbortSignal.timeout(5000) });
  if (res.status === 429) throw new GiphyQuotaError('Quota GIPHY atteint');
  if (!res.ok) throw new Error(`GIPHY a répondu ${res.status}`);
  const body = (await res.json()) as { data?: any[] };

  const results: GifSearchResult[] = [];
  for (const item of body.data || []) {
    const previewUrl = giphyMediaUrl(
      item?.images?.fixed_height_small?.url || item?.images?.fixed_height?.url,
    );
    const originalUrl = giphyMediaUrl(
      item?.images?.original?.url || item?.images?.downsized_medium?.url,
    );
    if (typeof item?.id !== 'string' || !previewUrl || !originalUrl) continue;
    results.push({
      id: item.id,
      title: typeof item.title === 'string' ? item.title.slice(0, 200) : '',
      previewUrl,
      originalUrl,
    });
  }
  return results;
}

export const gifRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  const routeOptions = {
    preHandler: [fastify.authenticate],
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
  };

  const respond = async (request: any, reply: any, path: 'trending' | 'search', query?: string) => {
    if (!env.GIPHY_API_KEY) {
      return reply.status(503).send({ error: 'Recherche de GIFs indisponible.' });
    }
    const cacheKey = `${path}:${query ?? ''}`;
    const cached = getCached(cacheKey);
    if (cached?.fresh) return reply.send(cached.data);
    if (!takeGiphyCall(request.user.sub)) {
      if (cached) return reply.send(cached.data);
      return reply
        .status(429)
        .send({ error: 'Trop de recherches de GIFs : réessayez dans un moment.' });
    }
    try {
      const results = await fetchGiphy(path, query);
      setCached(cacheKey, results);
      return reply.send(results);
    } catch (err) {
      if (cached) return reply.send(cached.data); // an old result rather than nothing
      if (err instanceof GiphyQuotaError) {
        request.log.warn('Quota horaire GIPHY atteint');
        return reply
          .status(429)
          .send({ error: 'Quota de GIFs atteint, réessayez dans quelques minutes.' });
      }
      request.log.warn({ err }, 'Recherche GIPHY impossible');
      return reply.status(502).send({ error: 'GIPHY ne répond pas. Réessayez plus tard.' });
    }
  };

  app.get('/trending', routeOptions, async (request, reply) => respond(request, reply, 'trending'));

  app.get(
    '/search',
    {
      ...routeOptions,
      schema: { querystring: z.object({ q: z.string().trim().min(3).max(100) }) },
    },
    // Normalized query (lowercase, single spaces): "Chat  " and "chat" share the same cache
    async (request, reply) =>
      respond(request, reply, 'search', request.query.q.toLowerCase().replace(/\s+/g, ' ')),
  );
};
