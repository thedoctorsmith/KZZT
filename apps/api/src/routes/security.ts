import { FastifyPluginAsync } from 'fastify';

/**
 * Collects Content-Security-Policy violations sent by browsers
 * (CSP header `report-uri /api/security/csp-report`, set in apps/web/nginx.conf.template).
 *
 * Each distinct violation is logged only once per hour, in a compact form
 * ("[CSP]" prefix: `docker logs kzzt_api_prod | grep CSP`). URL parameters
 * are stripped so a token or personal data is never logged.
 */

interface CspViolation {
  directive: string;
  blocked: string;
  source: string;
  disposition: string;
}

const DEDUP_WINDOW_MS = 60 * 60 * 1000;
const MAX_TRACKED = 1000;
const lastLogged = new Map<string, number>();

function str(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

/** Reduces a URL to origin + path (no parameters or fragment); keeps the keywords (inline, eval…). */
function stripUrl(value: string): string {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (
      url.protocol === 'http:' ||
      url.protocol === 'https:' ||
      url.protocol === 'wss:' ||
      url.protocol === 'ws:'
    ) {
      return `${url.origin}${url.pathname}`;
    }
    return `${url.protocol}`;
  } catch {
    return value.split(/[?#]/)[0] ?? '';
  }
}

function normalize(report: Record<string, unknown>): CspViolation {
  return {
    directive: str(
      report['effective-directive'] ?? report.effectiveDirective ?? report['violated-directive'],
      80,
    ),
    blocked: stripUrl(str(report['blocked-uri'] ?? report.blockedURL)),
    source: (() => {
      const file = stripUrl(str(report['source-file'] ?? report.sourceFile));
      const line = report['line-number'] ?? report.lineNumber;
      return file ? `${file}${typeof line === 'number' ? `:${line}` : ''}` : '';
    })(),
    disposition: str(report.disposition, 16) || 'report',
  };
}

function extractViolations(body: unknown): CspViolation[] {
  // Legacy format (report-uri): { "csp-report": { ... } }
  if (body && typeof body === 'object' && !Array.isArray(body) && 'csp-report' in body) {
    const report = (body as Record<string, unknown>)['csp-report'];
    return report && typeof report === 'object'
      ? [normalize(report as Record<string, unknown>)]
      : [];
  }
  // Reporting API (report-to): [{ type: "csp-violation", body: { ... } }]
  if (Array.isArray(body)) {
    return body
      .slice(0, 20)
      .filter(
        (entry) =>
          entry && typeof entry === 'object' && entry.type === 'csp-violation' && entry.body,
      )
      .map((entry) => normalize(entry.body as Record<string, unknown>));
  }
  return [];
}

export const securityRoutes: FastifyPluginAsync = async (fastify) => {
  // MIME types browsers send for reports (limited to 16 KB)
  fastify.addContentTypeParser(
    ['application/csp-report', 'application/reports+json'],
    { parseAs: 'string', bodyLimit: 16 * 1024 },
    (_request, body, done) => {
      try {
        done(null, JSON.parse(body as string));
      } catch {
        done(null, null);
      }
    },
  );

  fastify.post(
    '/csp-report',
    {
      bodyLimit: 16 * 1024,
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const now = Date.now();
      for (const v of extractViolations(request.body)) {
        if (!v.directive) continue;
        const key = `${v.directive}|${v.blocked}|${v.source}`;
        const previous = lastLogged.get(key);
        if (previous && now - previous < DEDUP_WINDOW_MS) continue;

        if (lastLogged.size >= MAX_TRACKED) {
          for (const [k, t] of lastLogged) {
            if (now - t >= DEDUP_WINDOW_MS) lastLogged.delete(k);
          }
          if (lastLogged.size >= MAX_TRACKED) continue;
        }
        lastLogged.set(key, now);
        request.log.warn(
          `[CSP] ${v.disposition} directive=${v.directive} bloqué=${v.blocked || '-'} source=${v.source || '-'}`,
        );
      }
      return reply.status(204).send();
    },
  );
};
