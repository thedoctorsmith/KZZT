import fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import sensible from '@fastify/sensible';
import rateLimit from '@fastify/rate-limit';
import helmet from '@fastify/helmet';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { env } from './config/env.js';
import { ALLOWED_ORIGINS } from './config/origins.js';
import { setupSocketIO, getPresenceDiagnostics } from './socket/index.js';
import { redis } from './redis/index.js';
import { db, schema } from './db/index.js';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { authPlugin } from './plugins/auth.js';
import { authRoutes } from './routes/auth.js';
import { serverRoutes } from './routes/servers.js';
import { messageRoutes } from './routes/messages.js';
import { uploadRoutes } from './routes/upload.js';
import { friendRoutes } from './routes/friends.js';
import { adminRoutes } from './routes/admin.js';
import { updateRoutes } from './routes/updates.js';
import { securityRoutes } from './routes/security.js';
import { voiceRoutes } from './routes/voice.js';
import { linkPreviewRoutes } from './routes/linkPreview.js';
import { gifRoutes } from './routes/gifs.js';
import { keyboardSoundRoutes } from './routes/keyboardSounds.js';
import { arenaRoutes } from './routes/arena.js';
import { cosmeticsRoutes } from './routes/cosmetics.js';
import { accountRoutes } from './routes/account.js';
import { reportRoutes } from './routes/reports.js';
import { feedbackRoutes } from './routes/feedback.js';
import { steamRoutes } from './routes/steam.js';
import { getClientIp, isInternalAddress } from './config/clientIp.js';
import { handleUncaughtError } from './config/publicError.js';
import { FriendService } from './services/friend.service.js';
import { MessageService } from './services/message.service.js';
import { startMaintenanceScheduler } from './services/maintenance.service.js';
import { MusicService } from './services/music.service.js';
import { enterLocale, pickLocale, translatePayload } from './i18n/index.js';

// Production: creates the database schema on a fresh install, then applies new migrations
// (apps/api/drizzle, generated with `pnpm --filter @kzzt/api db:generate`). Before anything
// else: the realtime setup below already reads the database.
if (env.NODE_ENV === 'production') {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
}

const app = fastify({
  logger: {
    transport:
      env.NODE_ENV === 'development'
        ? {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'HH:MM:ss Z',
              ignore: 'pid,hostname',
            },
          }
        : undefined,
  },
});

// Zod type provider for Fastify
app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);
// Clients only ever see messages written for them (see UserError)
app.setErrorHandler(handleUncaughtError);

// Language of each request (Accept-Language, set by the web app): messages and e-mails follow it
app.addHook('onRequest', (request, _reply, done) => {
  enterLocale(pickLocale(request.headers['accept-language']));
  done();
});
app.addHook('preSerialization', (request, _reply, payload, done) => {
  done(null, translatePayload(payload, pickLocale(request.headers['accept-language'])));
});

// Helmet HTTP security headers
await app.register(helmet, {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'", env.CLIENT_URL, 'ws:', 'wss:'],
    },
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allows avatars and uploads to load from the frontend
});

// Rate limiting (DDoS / brute force)
// Behind Cloudflare → cloudflared → Caddy, the API sees the proxy's IP for everyone:
// use the real IP forwarded by Cloudflare, only when the connection comes from the internal network
// (so a request arriving straight from the Internet cannot spoof another IP).

await app.register(rateLimit, {
  max: 300, // 300 requests / minute per IP
  timeWindow: '1 minute',
  keyGenerator: (request) => getClientIp(request),
  allowList: ['127.0.0.1'], // exempt in local dev
});

// CORS: only the known origins (web app, public domain), the Tauri desktop app and localhost
const allowedOrigins = ALLOWED_ORIGINS;

await app.register(cors, {
  origin: (origin, cb) => {
    if (
      !origin ||
      allowedOrigins.has(origin) ||
      origin.startsWith('tauri://') ||
      origin.startsWith('http://localhost:')
    ) {
      cb(null, true);
      return;
    }
    cb(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
});

await app.register(cookie, {
  secret: env.JWT_REFRESH_SECRET,
  parseOptions: {},
});

await app.register(sensible);

// File uploads with a strict limit (10 MB)
await app.register(multipart, {
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 Mo
  },
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

await app.register(fastifyStatic, {
  root: uploadsDir,
  prefix: '/uploads/',
  decorateReply: false,
  // Files uploaded by users must never be able to run a script
  // on the app's domain, even when opened directly in a tab (e.g. old SVGs).
  // (PDFs are excluded: Chrome refuses to show them under a strict CSP, and its viewer is already isolated.)
  setHeaders: (reply, filePath) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    if (filePath.toLowerCase().endsWith('.pdf')) {
      reply.removeHeader('Content-Security-Policy');
      return;
    }
    reply.header(
      'Content-Security-Policy',
      "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    );
  },
});

// Attach Socket.IO to Fastify's native HTTP server
const io = setupSocketIO(app.server);
(app as any).io = io;

// Register the authentication plugins & routes
await app.register(authPlugin);
await app.register(authRoutes, { prefix: '/api/auth' });
await app.register(serverRoutes, { prefix: '/api/servers' });
await app.register(messageRoutes, { prefix: '/api' });
await app.register(uploadRoutes, { prefix: '/api' });
await app.register(friendRoutes, { prefix: '/api/friends' });
await app.register(accountRoutes, { prefix: '/api/account' });
await app.register(reportRoutes, { prefix: '/api/reports' });
await app.register(feedbackRoutes, { prefix: '/api/feedback' });
await app.register(adminRoutes, { prefix: '/api/admin' });
await app.register(updateRoutes, { prefix: '/api/updates' });
await app.register(securityRoutes, { prefix: '/api/security' });
await app.register(voiceRoutes, { prefix: '/api/voice' });
await app.register(linkPreviewRoutes, { prefix: '/api' });
await app.register(gifRoutes, { prefix: '/api/gifs' });
await app.register(keyboardSoundRoutes, { prefix: '/api/keyboard-sounds' });
await app.register(arenaRoutes, { prefix: '/api/arena' });
await app.register(cosmeticsRoutes, { prefix: '/api/cosmetics' });
await app.register(steamRoutes, { prefix: '/api/steam' });

// Realtime presence diagnostics: DEVELOPMENT only and from the local machine
if (env.NODE_ENV === 'development') {
  app.get('/api/dev/presence', async (request, reply) => {
    if (!isInternalAddress(request.socket.remoteAddress) || request.headers['cf-connecting-ip']) {
      return reply.status(404).send({ error: 'Not Found' });
    }
    const usernames = new Map(
      (
        await db.select({ id: schema.users.id, username: schema.users.username }).from(schema.users)
      ).map((u) => [u.id, u.username]),
    );
    return reply.send(
      getPresenceDiagnostics().map((p) => ({ user: usernames.get(p.userId) ?? p.userId, ...p })),
    );
  });
}

// Health check (for Docker)
app.get('/api/health', async (_request, reply) => {
  let dbStatus = 'ok';
  const redisStatus = redis.status === 'ready' ? 'ok' : redis.status || 'offline';

  try {
    await db.execute(sql`SELECT 1`);
  } catch {
    dbStatus = 'degraded';
  }

  const memory = process.memoryUsage();
  const isHealthy = dbStatus === 'ok';

  // Minimal answer for the outside; internal details only for the private network (local monitoring)
  if (!isInternalAddress(_request.socket.remoteAddress) || _request.headers['cf-connecting-ip']) {
    return reply.status(isHealthy ? 200 : 503).send({ status: isHealthy ? 'healthy' : 'degraded' });
  }

  return reply.status(isHealthy ? 200 : 503).send({
    status: isHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
    uptimeSeconds: Math.floor(process.uptime()),
    services: {
      database: dbStatus,
      redis: redisStatus,
      socketIO: {
        connectedClients: io.engine.clientsCount,
      },
    },
    system: {
      heapUsedMB: Math.round((memory.heapUsed / 1024 / 1024) * 100) / 100,
      heapTotalMB: Math.round((memory.heapTotal / 1024 / 1024) * 100) / 100,
      rssMB: Math.round((memory.rss / 1024 / 1024) * 100) / 100,
    },
  });
});

// Prometheus metrics
app.get('/api/metrics', async (request, reply) => {
  if (!isInternalAddress(request.socket.remoteAddress) || request.headers['cf-connecting-ip']) {
    return reply.status(404).send({ error: 'Not found' });
  }
  const memory = process.memoryUsage();
  return {
    uptime_seconds: process.uptime(),
    connected_sockets: io.engine.clientsCount,
    memory_heap_used_bytes: memory.heapUsed,
    memory_heap_total_bytes: memory.heapTotal,
    memory_rss_bytes: memory.rss,
  };
});

// Server startup
const start = async () => {
  try {
    // Automatic idempotent migration for email verification
    try {
      await db.execute(sql`
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified" boolean DEFAULT true NOT NULL;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_admin" boolean DEFAULT false NOT NULL;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "known_devices" jsonb DEFAULT '[]'::jsonb NOT NULL;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "dm_policy" varchar(16) DEFAULT 'servers' NOT NULL;
        ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "session_id" uuid DEFAULT gen_random_uuid() NOT NULL;
        ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "device" varchar(120) DEFAULT 'Appareil inconnu' NOT NULL;
        ALTER TABLE "refresh_tokens" ADD COLUMN IF NOT EXISTS "signed_in_at" timestamp with time zone DEFAULT now() NOT NULL;
        CREATE INDEX IF NOT EXISTS "refresh_tokens_user_session_idx" ON "refresh_tokens" ("user_id", "session_id");
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "stealth_key_encrypted" text;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "stealth_key_hash" varchar(64);
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "suspended_at" timestamp with time zone;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "suspended_until" timestamp with time zone;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "suspension_reason" varchar(255);
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "suspended_by" uuid;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "two_factor_secret_encrypted" text;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "two_factor_enabled_at" timestamp with time zone;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "two_factor_pending_secret_encrypted" text;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "two_factor_last_step" integer;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "legal_accepted_version" varchar(32);
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "legal_accepted_at" timestamp with time zone;
        CREATE TABLE IF NOT EXISTS "email_verification_tokens" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "token_hash" varchar(255) NOT NULL UNIQUE,
          "invite_server_id" uuid,
          "expires_at" timestamp with time zone NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "email_verification_user_idx" ON "email_verification_tokens" ("user_id");
        CREATE INDEX IF NOT EXISTS "email_verification_token_idx" ON "email_verification_tokens" ("token_hash");
        ALTER TABLE "email_verification_tokens" ADD COLUMN IF NOT EXISTS "poll_token_hash" varchar(255);
        ALTER TABLE "email_verification_tokens" ADD COLUMN IF NOT EXISTS "verified" boolean DEFAULT false NOT NULL;
        CREATE INDEX IF NOT EXISTS "email_verification_poll_token_idx" ON "email_verification_tokens" ("poll_token_hash");
        CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "token_hash" varchar(255) NOT NULL UNIQUE,
          "expires_at" timestamp with time zone NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "password_reset_user_idx" ON "password_reset_tokens" ("user_id");
        CREATE INDEX IF NOT EXISTS "password_reset_token_idx" ON "password_reset_tokens" ("token_hash");
        ALTER TABLE "email_verification_tokens" ADD COLUMN IF NOT EXISTS "invite_user_id" uuid;
        CREATE TABLE IF NOT EXISTS "friend_invites" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "code" varchar(32) NOT NULL UNIQUE,
          "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "max_uses" integer DEFAULT 0,
          "uses" integer DEFAULT 0 NOT NULL,
          "expires_at" timestamp with time zone,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "friend_invite_code_idx" ON "friend_invites" ("code");
        CREATE INDEX IF NOT EXISTS "friend_invite_user_idx" ON "friend_invites" ("user_id");
        CREATE TABLE IF NOT EXISTS "user_blocks" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "blocker_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "blocked_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "user_blocks_pair_idx" ON "user_blocks" ("blocker_id", "blocked_id");
        CREATE INDEX IF NOT EXISTS "user_blocks_blocked_idx" ON "user_blocks" ("blocked_id");
        CREATE TABLE IF NOT EXISTS "server_bans" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "server_id" uuid NOT NULL REFERENCES "public"."servers"("id") ON DELETE cascade,
          "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "banned_by" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "reason" varchar(255),
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "server_bans_pair_idx" ON "server_bans" ("server_id", "user_id");
        CREATE TABLE IF NOT EXISTS "feedback" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "user_id" uuid REFERENCES "public"."users"("id") ON DELETE cascade,
          "type" varchar(16) NOT NULL,
          "message" text NOT NULL,
          "context" jsonb NOT NULL,
          "status" varchar(16) DEFAULT 'OPEN' NOT NULL,
          "resolved_by" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "resolved_at" timestamp with time zone,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "feedback_status_created_idx" ON "feedback" ("status", "created_at");
        CREATE INDEX IF NOT EXISTS "feedback_user_idx" ON "feedback" ("user_id");
        ALTER TABLE "feedback" ADD COLUMN IF NOT EXISTS "reply" text;
        ALTER TABLE "feedback" ADD COLUMN IF NOT EXISTS "replied_at" timestamp with time zone;
        ALTER TABLE "feedback" ADD COLUMN IF NOT EXISTS "reply_seen_at" timestamp with time zone;
        CREATE TABLE IF NOT EXISTS "reports" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "reporter_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "target_type" varchar(16) NOT NULL,
          "reported_user_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "message_id" uuid,
          "server_id" uuid,
          "context" varchar(200),
          "content_snapshot" text,
          "attachments_snapshot" jsonb DEFAULT '[]'::jsonb,
          "reason" varchar(32) NOT NULL,
          "details" text,
          "status" varchar(16) DEFAULT 'OPEN' NOT NULL,
          "resolution_note" text,
          "resolved_by" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "resolved_at" timestamp with time zone,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "reports_status_created_idx" ON "reports" ("status", "created_at");
        CREATE INDEX IF NOT EXISTS "reports_message_idx" ON "reports" ("message_id");
        CREATE TABLE IF NOT EXISTS "admin_audit_log" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "admin_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "action" varchar(80) NOT NULL,
          "target_type" varchar(32),
          "target_id" uuid,
          "target_label" varchar(255),
          "details" jsonb,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "admin_audit_created_idx" ON "admin_audit_log" ("created_at");
        CREATE TABLE IF NOT EXISTS "two_factor_backup_codes" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "code_hash" varchar(64) NOT NULL,
          "used_at" timestamp with time zone,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "two_factor_backup_user_idx" ON "two_factor_backup_codes" ("user_id");
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "invited_by_id" uuid REFERENCES "public"."users"("id") ON DELETE set null;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "invited_via" varchar(16);
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "invite_quota_reset_at" timestamp with time zone;
        CREATE INDEX IF NOT EXISTS "users_invited_by_idx" ON "users" ("invited_by_id", "created_at");
        CREATE TABLE IF NOT EXISTS "platform_settings" (
          "key" varchar(64) PRIMARY KEY NOT NULL,
          "value" jsonb NOT NULL,
          "updated_by" uuid,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE TABLE IF NOT EXISTS "server_audit_log" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "server_id" uuid NOT NULL REFERENCES "public"."servers"("id") ON DELETE cascade,
          "actor_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "action" varchar(32) NOT NULL,
          "target_label" varchar(255),
          "details" jsonb,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "server_audit_server_created_idx" ON "server_audit_log" ("server_id", "created_at");
        -- Musique partagée dans les salons textuels
        ALTER TABLE "channels" ADD COLUMN IF NOT EXISTS "music_enabled" boolean DEFAULT false NOT NULL;
        -- Mode lent des salons textuels
        ALTER TABLE "channels" ADD COLUMN IF NOT EXISTS "slowmode_seconds" integer DEFAULT 0 NOT NULL;
        CREATE TABLE IF NOT EXISTS "channel_music_tracks" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "channel_id" uuid NOT NULL REFERENCES "public"."channels"("id") ON DELETE cascade,
          "video_id" varchar(11) NOT NULL,
          "title" varchar(200) NOT NULL,
          "author" varchar(120),
          "duration_sec" integer,
          "added_by" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "position" integer NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "channel_music_tracks_channel_pos_idx" ON "channel_music_tracks" ("channel_id", "position");
        CREATE TABLE IF NOT EXISTS "channel_music_state" (
          "channel_id" uuid PRIMARY KEY NOT NULL REFERENCES "public"."channels"("id") ON DELETE cascade,
          "current_track_id" uuid,
          "playing" boolean DEFAULT false NOT NULL,
          "auto_paused" boolean DEFAULT false NOT NULL,
          "started_at" timestamp with time zone,
          "paused_position_ms" integer DEFAULT 0 NOT NULL,
          "version" integer DEFAULT 0 NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE TABLE IF NOT EXISTS "channel_music_log" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "channel_id" uuid NOT NULL REFERENCES "public"."channels"("id") ON DELETE cascade,
          "actor_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "action" varchar(16) NOT NULL,
          "track_title" varchar(200),
          "detail" varchar(64),
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "channel_music_log_channel_created_idx" ON "channel_music_log" ("channel_id", "created_at");
        -- Sons de frappe de l'atelier sonore
        CREATE TABLE IF NOT EXISTS "keyboard_sound_profiles" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "name" varchar(32) NOT NULL,
          "params" jsonb NOT NULL,
          "created_by" uuid REFERENCES "public"."users"("id") ON DELETE set null,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        -- Connexion par code QR
        CREATE TABLE IF NOT EXISTS "qr_login_requests" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "code_hash" varchar(64) NOT NULL UNIQUE,
          "poll_hash" varchar(64) NOT NULL UNIQUE,
          "status" varchar(16) DEFAULT 'pending' NOT NULL,
          "approved_by" uuid REFERENCES "public"."users"("id") ON DELETE cascade,
          "device" varchar(120) NOT NULL,
          "ip" varchar(64) NOT NULL,
          "expires_at" timestamp with time zone NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        -- Arène : le bot de chaque joueur
        CREATE TABLE IF NOT EXISTS "arena_bots" (
          "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "name" varchar(16) NOT NULL,
          "stats" jsonb NOT NULL,
          "skill" varchar(16) NOT NULL,
          "wins" integer DEFAULT 0 NOT NULL,
          "fights" integer DEFAULT 0 NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        ALTER TABLE "arena_bots" ADD COLUMN IF NOT EXISTS "look" jsonb;
        -- Skins de profil : les victoires déjà acquises comptent (reprises une seule fois, à la création de la colonne)
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "cosmetics" jsonb;
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'arena_bots' AND column_name = 'skin_wins') THEN
            ALTER TABLE "arena_bots" ADD COLUMN "skin_wins" integer DEFAULT 0 NOT NULL;
            UPDATE "arena_bots" SET "skin_wins" = "wins";
          END IF;
        END $$;
        CREATE TABLE IF NOT EXISTS "arena_daily_wins" (
          "winner_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "opponent_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "day" date NOT NULL,
          "count" integer DEFAULT 1 NOT NULL,
          PRIMARY KEY ("winner_id", "opponent_id", "day")
        );
        CREATE TABLE IF NOT EXISTS "channel_visits" (
          "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "channel_id" uuid NOT NULL REFERENCES "public"."channels"("id") ON DELETE cascade,
          "last_seen_at" timestamp with time zone NOT NULL,
          "reactions_received" integer DEFAULT 0 NOT NULL,
          PRIMARY KEY ("user_id", "channel_id")
        );
        -- Steam : compte lié et copie de la bibliothèque
        CREATE TABLE IF NOT EXISTS "steam_accounts" (
          "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "steam_id" varchar(20) NOT NULL UNIQUE,
          "persona_name" varchar(64) NOT NULL,
          "avatar_url" text,
          "share_library" boolean DEFAULT false NOT NULL,
          "share_playing" boolean DEFAULT false NOT NULL,
          "library_status" varchar(16) DEFAULT 'pending' NOT NULL,
          "games_synced_at" timestamp with time zone,
          "linked_at" timestamp with time zone DEFAULT now() NOT NULL
        );
        CREATE TABLE IF NOT EXISTS "user_steam_games" (
          "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "app_id" integer NOT NULL,
          "name" varchar(255) NOT NULL,
          "icon_hash" varchar(64),
          "playtime_minutes" integer DEFAULT 0 NOT NULL,
          PRIMARY KEY ("user_id", "app_id")
        );
        CREATE INDEX IF NOT EXISTS "user_steam_games_app_idx" ON "user_steam_games" ("app_id");
        ALTER TABLE "steam_accounts" ALTER COLUMN "share_library" SET DEFAULT false, ALTER COLUMN "share_playing" SET DEFAULT false;
        -- Bibliothèques non partagées : plus aucune copie (elles étaient encore recopiées jusqu'à la 0.16.0)
        DELETE FROM "user_steam_games" g USING "steam_accounts" a WHERE a."user_id" = g."user_id" AND NOT a."share_library";
        UPDATE "steam_accounts" SET "library_status" = 'pending', "games_synced_at" = NULL WHERE NOT "share_library" AND "games_synced_at" IS NOT NULL;
        -- Les liens d'ami créés avant la limite de durée expirent 7 jours après ce déploiement
        UPDATE "friend_invites" SET "expires_at" = now() + interval '7 days' WHERE "expires_at" IS NULL;
        -- Bac à sable de code retiré : ses messages (salons et privés) et leurs colonnes disparaissent
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'messages' AND column_name = 'code_snippet') THEN
            DELETE FROM "messages" WHERE "code_snippet" IS NOT NULL;
            ALTER TABLE "messages" DROP COLUMN "code_snippet";
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'direct_messages' AND column_name = 'code_snippet') THEN
            DELETE FROM "direct_messages" WHERE "code_snippet" IS NOT NULL;
            ALTER TABLE "direct_messages" DROP COLUMN "code_snippet";
          END IF;
        END $$;
      `);
      app.log.info(
        '✔ Schéma de vérification, réinitialisation de mot de passe et administration du réseau vérifié.',
      );
    } catch (migErr) {
      app.log.warn({ err: migErr }, 'Avertissement lors de la migration du schéma');
    }

    try {
      await FriendService.ensureTableExists();
      await MessageService.initTableSchema();
      app.log.info('✔ Schéma des messages directs (DMs) et sondages vérifié.');
    } catch (dmErr) {
      app.log.warn(
        { err: dmErr },
        'Avertissement lors de la vérification de la table direct_messages',
      );
    }

    // Music: nobody is connected yet, ongoing playback is paused automatically
    try {
      const paused = await MusicService.pauseAllOnStartup();
      if (paused)
        app.log.info(`✔ Musique : ${paused} salon(s) en pause jusqu'au retour d'un auditeur.`);
    } catch (musicErr) {
      app.log.warn({ err: musicErr }, 'Avertissement lors de la mise en pause de la musique');
    }

    // Redis connection attempt
    redis.connect().catch(() => {});

    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`🚀 Serveur API démarré sur http://localhost:${env.PORT}`);
    // Automatic purges (retention periods from the privacy policy)
    startMaintenanceScheduler(app.log);
    app.log.info(`🔌 Socket.IO prêt pour le client sur ${env.CLIENT_URL}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();
