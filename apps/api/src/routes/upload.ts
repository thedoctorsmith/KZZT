import { FastifyPluginAsync } from 'fastify';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pipeline } from 'stream/promises';
import { fileURLToPath } from 'url';

// Allowed MIME types (allowlist).
// SVG is excluded: it can embed JavaScript running on the app's domain (stored XSS).
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
]);

const EXTENSION_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
};

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 Mo

// Per-account quota: protects the server's disk from an account uploading files in a loop.
// shortcut: in-memory counters (a single API process, reset on restart), move them to Redis if the API runs as several instances
const BURST_MAX_FILES = 30;
const BURST_WINDOW_MS = 10 * 60 * 1000;
const DAILY_MAX_BYTES = 300 * 1024 * 1024;
const usage = new Map<
  string,
  { burstStart: number; burstCount: number; day: string; bytes: number }
>();

/** Why the upload is refused, or null if the account can still upload a file. */
function quotaError(userId: string): string | null {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  let u = usage.get(userId);
  if (!u || u.day !== day) {
    u = { burstStart: now, burstCount: 0, day, bytes: u?.day === day ? u.bytes : 0 };
    usage.set(userId, u);
  }
  if (now - u.burstStart > BURST_WINDOW_MS) {
    u.burstStart = now;
    u.burstCount = 0;
  }
  if (u.bytes >= DAILY_MAX_BYTES) return 'Limite d’envoi de fichiers atteinte pour aujourd’hui.';
  if (u.burstCount >= BURST_MAX_FILES)
    return 'Trop de fichiers envoyés : réessayez dans quelques minutes.';
  u.burstCount++;
  return null;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, '../../uploads');

export const uploadRoutes: FastifyPluginAsync = async (fastify) => {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  // Attachment upload
  fastify.post(
    '/upload',
    {
      preHandler: [fastify.authenticate],
    },
    async (request, reply) => {
      const refused = quotaError(request.user.sub);
      if (refused) return reply.status(429).send({ error: refused });

      const data = await request.file({
        limits: {
          fileSize: MAX_FILE_SIZE,
          files: 1,
        },
      });

      if (!data) {
        return reply.status(400).send({ error: 'Aucun fichier transmis' });
      }

      const mimeType = data.mimetype.toLowerCase();

      // Allowlist check
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return reply.status(400).send({
          error: `Format de fichier non autorisé (${mimeType}). Formats supportés : JPG, PNG, WEBP, GIF, PDF, TXT.`,
        });
      }

      // Random, unguessable file name
      const extension = EXTENSION_MAP[mimeType] || '.bin';
      const randomName = `${crypto.randomUUID()}${extension}`;
      const filePath = path.join(uploadsDir, randomName);

      // Write the file to disk
      await pipeline(data.file, fs.createWriteStream(filePath));

      // Size of the saved file
      const stats = fs.statSync(filePath);
      usage.get(request.user.sub)!.bytes += stats.size;

      // Relative public URL (works behind Caddy, on a subdomain or on localhost)
      const fileUrl = `/uploads/${randomName}`;

      return reply.status(201).send({
        url: fileUrl,
        filename: (data.filename || 'fichier').slice(0, 255),
        fileSize: stats.size,
        mimeType: mimeType,
      });
    },
  );
};
