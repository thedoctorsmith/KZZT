import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import dns from 'dns';
import http from 'http';
import https from 'https';
import { BlockList, isIP } from 'net';
import crypto from 'crypto';
import type { LinkPreviewMetadata } from '@kzzt/shared';
import { redis } from '../redis/index.js';
import { extractYouTubeId } from '../services/youtube.js';
import { proxiedImageUrl, proxySignature } from '../config/imageProxy.js';

const linkPreviewQuerySchema = z.object({
  url: z.string().min(1).max(2048),
});

// Local in-memory LRU cache (1000 entries, 24h TTL)
const memoryCache = new Map<string, { data: LinkPreviewMetadata; expiresAt: number }>();
const MAX_CACHE_SIZE = 1000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 heures

function getFromMemoryCache(key: string): LinkPreviewMetadata | null {
  const item = memoryCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return item.data;
}

function setToMemoryCache(key: string, data: LinkPreviewMetadata): void {
  if (memoryCache.size >= MAX_CACHE_SIZE) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

/**
 * Strict protection against SSRF (server-side request forgery).
 * The IP address is checked at connection time (not only beforehand), and on every redirect:
 * no DNS rebinding, no redirect to the internal network (postgres, redis, cloud metadata…).
 */
// Non-public ranges. `BlockList` understands every IPv6 notation, including IPv4-mapped
// addresses (e.g. ::ffff:7f00:1 = 127.0.0.1), which a hand-written filter lets through.
const BLOCKED_RANGES = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], // not routable
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local / cloud metadata
  ['172.16.0.0', 12], // private (Docker networks)
  ['192.0.0.0', 24], // IETF reserved
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmark
  ['224.0.0.0', 3], // multicast and reserved
] as const) {
  BLOCKED_RANGES.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 96], // unspecified, loopback and IPv4-compatible
  ['64:ff9b::', 96], // NAT64
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
  ['2001:db8::', 32], // documentation
] as const) {
  BLOCKED_RANGES.addSubnet(network, prefix, 'ipv6');
}

function isPublicIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !BLOCKED_RANGES.check(ip, 'ipv4');
  if (family === 6) return !BLOCKED_RANGES.check(ip, 'ipv6');
  return false;
}

function isAllowedUrl(parsed: URL): boolean {
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan') ||
    (!host.includes('.') && !isIP(host)) // noms courts (ex. "postgres", "redis", "api")
  ) {
    return false;
  }
  return isIP(host) ? isPublicIp(host) : true;
}

/** DNS lookup that refuses any non-public address (called at connection time). */
const safeLookup: typeof dns.lookup = ((hostname: string, options: any, callback: any) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses: dns.LookupAddress[]) => {
    if (err) return callback(err);
    const list = Array.isArray(addresses) ? addresses : [];
    if (list.length === 0 || list.some((a) => !isPublicIp(a.address))) {
      return callback(new Error('Adresse réseau interdite'));
    }
    if (options?.all) return callback(null, list);
    return callback(null, list[0]!.address, list[0]!.family);
  });
}) as typeof dns.lookup;

interface SafeResponse {
  status: number;
  contentType: string;
  body: string;
  finalUrl: string;
  /** Binary content, in image mode only */
  image?: Buffer;
}

const MAX_PREVIEW_BYTES = 200 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// No SVG: it can contain script
const PROXY_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
]);

const MAX_REDIRECTS = 3;

/** GET request with SSRF validation, controlled redirects and a bounded read (stops after </head>). */
function safeFetchHtml(
  targetUrl: string,
  deadline: number,
  redirectsLeft = MAX_REDIRECTS,
  wantImage = false,
): Promise<SafeResponse> {
  return new Promise((resolve, reject) => {
    let parsed: URL;
    try {
      parsed = new URL(targetUrl);
    } catch {
      return reject(new Error('URL invalide'));
    }
    if (!isAllowedUrl(parsed)) {
      return reject(new Error('Accès à ce nom de domaine ou réseau interdit'));
    }

    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new Error('Délai dépassé'));

    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(
      parsed,
      {
        lookup: safeLookup,
        timeout: remaining,
        headers: {
          'User-Agent': 'KzztBot/1.0 (Link Preview Crawler)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,image/*;q=0.8,*/*;q=0.5',
          'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
        },
      },
      (res) => {
        const status = res.statusCode || 0;

        // Redirect: the new target is fully validated again
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) return reject(new Error('Trop de redirections'));
          let next: string;
          try {
            next = new URL(res.headers.location, parsed).href;
          } catch {
            return reject(new Error('Redirection invalide'));
          }
          return safeFetchHtml(next, deadline, redirectsLeft - 1, wantImage).then(resolve, reject);
        }

        const contentType = String(res.headers['content-type'] || '');
        if (wantImage) {
          const type = contentType.split(';')[0]!.trim().toLowerCase();
          if (status < 200 || status >= 300 || !PROXY_IMAGE_TYPES.has(type)) {
            res.destroy();
            return resolve({
              status: status >= 200 && status < 300 ? 415 : status,
              contentType: type,
              body: '',
              finalUrl: parsed.href,
            });
          }
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > MAX_IMAGE_BYTES) return res.destroy(new Error('Image trop lourde'));
            chunks.push(chunk);
          });
          res.on('end', () =>
            resolve({
              status,
              contentType: type,
              body: '',
              finalUrl: parsed.href,
              image: Buffer.concat(chunks),
            }),
          );
          res.on('error', reject);
          return;
        }
        if (contentType.startsWith('image/') || status < 200 || status >= 300) {
          res.destroy();
          return resolve({ status, contentType, body: '', finalUrl: parsed.href });
        }

        let body = '';
        let bytes = 0;
        res.setEncoding('utf-8');
        res.on('data', (chunk: string) => {
          bytes += Buffer.byteLength(chunk);
          body += chunk;
          if (bytes >= MAX_PREVIEW_BYTES || body.includes('</head>')) {
            res.destroy();
            resolve({ status, contentType, body, finalUrl: parsed.href });
          }
        });
        res.on('end', () => resolve({ status, contentType, body, finalUrl: parsed.href }));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('Délai dépassé')));
    req.on('error', reject);
  });
}

/**
 * Strips HTML tags and entities
 */
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();
}

/**
 * Small OpenGraph & meta parser (reads at most 200 KB of HTML)
 */
function extractMetaFromHtml(html: string, baseUrl: string): Partial<LinkPreviewMetadata> {
  const result: Partial<LinkPreviewMetadata> = {};

  // og:title or <title>
  const ogTitleMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i) ||
    html.match(/<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["']/i);
  if (ogTitleMatch && ogTitleMatch[1]) {
    result.title = decodeHtmlEntities(ogTitleMatch[1]);
  } else {
    const titleTagMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleTagMatch && titleTagMatch[1]) {
      result.title = decodeHtmlEntities(titleTagMatch[1]);
    }
  }

  // og:description or <meta name="description">
  const ogDescMatch =
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i) ||
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+name=["']twitter:description["'][^>]+content=["']([^"']+)["']/i);
  if (ogDescMatch && ogDescMatch[1]) {
    result.description = decodeHtmlEntities(ogDescMatch[1]);
  }

  // og:image or twitter:image
  const ogImgMatch =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
    html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
  if (ogImgMatch && ogImgMatch[1]) {
    const rawImg = ogImgMatch[1].trim();
    try {
      result.imageUrl = new URL(rawImg, baseUrl).href;
    } catch {
      result.imageUrl = rawImg;
    }
  }

  // 4. og:site_name
  const ogSiteMatch =
    html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i);
  if (ogSiteMatch && ogSiteMatch[1]) {
    result.siteName = decodeHtmlEntities(ogSiteMatch[1]);
  }

  // 5. theme-color
  const themeMatch = html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["']([^"']+)["']/i);
  if (themeMatch && themeMatch[1]) {
    result.themeColor = themeMatch[1].trim();
  }

  // 6. author
  const authorMatch = html.match(/<meta[^>]+name=["']author["'][^>]+content=["']([^"']+)["']/i);
  if (authorMatch && authorMatch[1]) {
    result.author = decodeHtmlEntities(authorMatch[1]);
  }

  return result;
}

export const linkPreviewRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Every preview image sent to the client goes through the proxy below (server cache included)
  app.addHook('preSerialization', async (_request, _reply, payload: any) =>
    typeof payload?.imageUrl === 'string' && /^https?:\/\//.test(payload.imageUrl)
      ? { ...payload, imageUrl: proxiedImageUrl(payload.imageUrl) }
      : payload,
  );

  // No authentication (an <img> tag does not send the token): the signature acts as the authorization
  app.get(
    '/link-preview/image',
    {
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
      schema: {
        querystring: z.object({ u: z.string().min(1).max(2048), s: z.string().length(22) }),
      },
    },
    async (request, reply) => {
      const { u, s } = request.query;
      const expected = proxySignature(u);
      if (!crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected))) {
        return reply.status(403).send({ error: 'Signature invalide' });
      }
      try {
        const res = await safeFetchHtml(u, Date.now() + 5000, MAX_REDIRECTS, true);
        if (!res.image)
          return reply.status(res.status >= 400 ? 404 : 415).send({ error: 'Image indisponible' });
        return (
          reply
            .header('Content-Type', res.contentType)
            .header('X-Content-Type-Options', 'nosniff')
            .header('Content-Security-Policy', "default-src 'none'; sandbox")
            // Cached by Cloudflare and the browser: the server only downloads it once
            .header('Cache-Control', 'public, max-age=86400, immutable')
            .send(res.image)
        );
      } catch {
        return reply.status(502).send({ error: 'Image indisponible' });
      }
    },
  );

  app.get(
    '/link-preview',
    {
      preHandler: [fastify.authenticate],
      config: {
        rateLimit: {
          max: 60,
          timeWindow: '1 minute',
        },
      },
      schema: {
        querystring: linkPreviewQuerySchema,
      },
    },
    async (request, reply) => {
      const { url } = request.query;

      // URL validation
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url);
      } catch {
        return reply.status(400).send({ error: 'URL invalide' });
      }

      // Strict SSRF protection (checked again at connection time and on every redirect)
      if (!isAllowedUrl(parsedUrl)) {
        return reply.status(403).send({
          error: 'Accès à ce nom de domaine ou réseau interdit par le protocole de sécurité.',
        });
      }

      const cacheKey = `lp:${crypto.createHash('sha256').update(url).digest('hex')}`;

      // Check the in-memory cache
      const cachedMem = getFromMemoryCache(cacheKey);
      if (cachedMem) {
        return reply.send(cachedMem);
      }

      // Check the Redis cache if available
      try {
        if (redis.status === 'ready') {
          const redisData = await redis.get(cacheKey);
          if (redisData) {
            const parsed = JSON.parse(redisData);
            setToMemoryCache(cacheKey, parsed);
            return reply.send(parsed);
          }
        }
      } catch {}

      // Dedicated route: YouTube
      const ytId = extractYouTubeId(url);
      if (ytId) {
        try {
          const oembedRes = await fetch(
            `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${ytId}&format=json`,
            { signal: AbortSignal.timeout(3000) },
          );

          if (oembedRes.ok) {
            const ytData = (await oembedRes.json()) as any;
            const preview: LinkPreviewMetadata = {
              url: `https://www.youtube.com/watch?v=${ytId}`,
              originalUrl: url,
              title: ytData.title || 'Vidéo YouTube',
              author: ytData.author_name || undefined,
              siteName: 'YouTube',
              imageUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
              themeColor: '#ff0000',
              mediaType: 'video',
              provider: 'youtube',
              videoId: ytId,
              iframeUrl: `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1`,
            };

            setToMemoryCache(cacheKey, preview);
            try {
              if (redis.status === 'ready') {
                await redis.setex(cacheKey, 86400, JSON.stringify(preview));
              }
            } catch {}

            return reply.send(preview);
          }
        } catch {
          // If the YouTube oEmbed is unreachable, fall back to predictable metadata
          const preview: LinkPreviewMetadata = {
            url: `https://www.youtube.com/watch?v=${ytId}`,
            originalUrl: url,
            title: 'Vidéo YouTube',
            siteName: 'YouTube',
            imageUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
            themeColor: '#ff0000',
            mediaType: 'video',
            provider: 'youtube',
            videoId: ytId,
            iframeUrl: `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1`,
          };
          setToMemoryCache(cacheKey, preview);
          return reply.send(preview);
        }
      }

      // Dedicated route: Spotify
      const isSpotify =
        parsedUrl.hostname.includes('spotify.com') || parsedUrl.hostname.includes('spotify.link');
      if (isSpotify) {
        try {
          const spotifyRes = await fetch(
            `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
            { signal: AbortSignal.timeout(3000) },
          );

          if (spotifyRes.ok) {
            const spData = (await spotifyRes.json()) as any;
            const preview: LinkPreviewMetadata = {
              url,
              originalUrl: url,
              title: spData.title || 'Contenu Spotify',
              siteName: 'Spotify',
              author: spData.provider_name || 'Spotify',
              imageUrl: spData.thumbnail_url || undefined,
              themeColor: '#1db954',
              mediaType: 'audio',
              provider: 'spotify',
              iframeUrl:
                typeof spData.iframe_url === 'string' &&
                spData.iframe_url.startsWith('https://open.spotify.com/embed')
                  ? spData.iframe_url
                  : undefined,
            };

            setToMemoryCache(cacheKey, preview);
            try {
              if (redis.status === 'ready') {
                await redis.setex(cacheKey, 86400, JSON.stringify(preview));
              }
            } catch {}

            return reply.send(preview);
          }
        } catch {}
      }

      // Generic Open Graph scraping (200 KB size limit and 3.5 s timeout)
      try {
        const response = await safeFetchHtml(url, Date.now() + 3500);

        if (response.status < 200 || response.status >= 300) {
          return reply.status(404).send({ error: `Erreur distante HTTP ${response.status}` });
        }

        // The link points straight to an image
        if (response.contentType.startsWith('image/')) {
          const preview: LinkPreviewMetadata = {
            url,
            originalUrl: url,
            siteName: parsedUrl.hostname,
            imageUrl: url,
            mediaType: 'photo',
            provider: 'generic',
          };
          setToMemoryCache(cacheKey, preview);
          return reply.send(preview);
        }

        // Bounded read (max 200 KB, stops after </head>) done by safeFetchHtml
        const htmlChunks = response.body;

        const meta = extractMetaFromHtml(htmlChunks, url);

        // Detect specific platforms
        let provider: LinkPreviewMetadata['provider'] = 'generic';
        let defaultColor = meta.themeColor;

        if (
          parsedUrl.hostname.includes('spotify.com') ||
          parsedUrl.hostname.includes('spotify.link')
        ) {
          provider = 'spotify';
          defaultColor = '#1db954';
          if (!meta.siteName) meta.siteName = 'Spotify';
        } else if (
          parsedUrl.hostname.includes('youtube.com') ||
          parsedUrl.hostname.includes('youtu.be')
        ) {
          provider = 'youtube';
          defaultColor = '#ff0000';
          if (!meta.siteName) meta.siteName = 'YouTube';
        } else if (parsedUrl.hostname.includes('twitch.tv')) {
          provider = 'twitch';
          defaultColor = '#9146ff';
        } else if (
          parsedUrl.hostname.includes('twitter.com') ||
          parsedUrl.hostname.includes('x.com')
        ) {
          provider = 'twitter';
          defaultColor = '#1d9bf0';
        } else if (parsedUrl.hostname.includes('github.com')) {
          provider = 'github';
          defaultColor = '#f0f6fc';
        }

        const preview: LinkPreviewMetadata = {
          url,
          originalUrl: url,
          title: meta.title || parsedUrl.hostname,
          description: meta.description,
          siteName: meta.siteName || parsedUrl.hostname.replace(/^www\./, ''),
          author: meta.author,
          imageUrl: meta.imageUrl,
          themeColor: defaultColor || '#38bdf8',
          mediaType: meta.imageUrl ? 'website' : 'article',
          provider,
        };

        setToMemoryCache(cacheKey, preview);
        try {
          if (redis.status === 'ready') {
            await redis.setex(cacheKey, 86400, JSON.stringify(preview));
          }
        } catch {}

        return reply.send(preview);
      } catch {
        return reply.status(502).send({ error: "Impossible d'extraire l'aperçu du lien." });
      }
    },
  );
};
