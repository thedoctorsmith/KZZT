import { z } from 'zod';
import * as dotenv from 'dotenv';
import path from 'path';

// Loads the .env file from the monorepo root
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

// Public values (present in the repository, .env.example or old deployment files):
// they must never be used in production.
const KNOWN_INSECURE_VALUES = new Set([
  'super_secret_jwt_access_key_change_in_production_min_32_chars!',
  'super_secret_jwt_refresh_key_change_in_production_min_32_chars!',
  'prod_super_secret_jwt_access_key_123456',
  'prod_super_secret_jwt_refresh_key_654321',
  'KZZT_DEV_INVITE_CODE',
]);

/**
 * Secret required in production (min. 32 characters, never a known value).
 * In development, a default value is provided so it starts without configuration.
 */
const secret = (devDefault: string) =>
  isProduction
    ? z
        .string({ error: 'required in production' })
        .min(32, 'must be at least 32 characters long in production')
        .refine(
          (val) => !KNOWN_INSECURE_VALUES.has(val),
          'publicly known value: generate a new secret',
        )
    : z.string().min(16).default(devDefault);

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  CLIENT_URL: z
    .string()
    .default('http://localhost:5173')
    .transform((val, ctx) => {
      // In production, CLIENT_URL is provided by docker-compose (https://${PUBLIC_DOMAIN})
      if (isProduction && (val.includes('localhost') || val.includes('127.0.0.1'))) {
        ctx.addIssue({
          code: 'custom',
          message: 'must be the public URL in production (set PUBLIC_DOMAIN)',
        });
        return z.NEVER;
      }
      return val;
    }),
  // Old public domain still accepted during a domain transition (e.g. old.example.org)
  LEGACY_DOMAIN: z
    .string()
    .optional()
    .transform((val) => (val ? val.trim().toLowerCase() : undefined))
    .refine(
      (val) => !val || /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(val),
      'invalid domain name',
    ),
  DATABASE_URL: isProduction
    ? z.string({ error: 'required in production' })
    : z.string().default('postgresql://kzzt:kzzt_secret@localhost:5433/kzzt'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: secret('super_secret_jwt_access_key_change_in_production_min_32_chars!'),
  JWT_REFRESH_SECRET: secret('super_secret_jwt_refresh_key_change_in_production_min_32_chars!'),
  // Encryption key for stealth keys. Historically derived from JWT_ACCESS_SECRET:
  // before changing JWT_ACCESS_SECRET, copy its old value here to keep the keys readable.
  STEALTH_KEY_SECRET: z.string().min(16).optional(),
  // Master invitation code (optional): without it, only server/friend invitations work
  INVITE_MASTER_CODE: isProduction
    ? z
        .string()
        .min(16, 'must be at least 16 characters long in production')
        .refine((val) => !KNOWN_INSECURE_VALUES.has(val), 'publicly known value: choose a new code')
        .optional()
    : z.string().default('KZZT_DEV_INVITE_CODE'),
  // SMTP settings for sending emails
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: z.preprocess((val) => val === 'true' || val === true, z.boolean()).default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default('kzzt@localhost'),
  // Language of e-mails and messages when a request does not say which one it wants (en or fr)
  DEFAULT_LOCALE: z.enum(['en', 'fr']).default('en'),
  // Cloudflare Turnstile CAPTCHA (sign-up, forgotten password). Without these two values, the
  // CAPTCHA is disabled (development); the site key is public, the secret key is not.
  TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  // Voice call relay (Cloudflare Realtime TURN). With these two values, every call goes
  // through the relay (participants no longer see each other's IP address); without them (development),
  // direct connection with Cloudflare's STUN only.
  CLOUDFLARE_TURN_KEY_ID: z.string().optional(),
  CLOUDFLARE_TURN_API_TOKEN: z.string().optional(),
  // GIPHY API key (GIF search), kept on the server. Without it, GIF search is unavailable.
  GIPHY_API_KEY: z.string().optional(),
  // Steam Web API key (kept on the server). Without it, Steam linking is hidden in the app.
  STEAM_API_KEY: z.string().optional(),
  // Security alerts for the admin (Telegram bot + the chat it writes to). Without them, alerts only go to the logs.
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  // Encryption key for two-factor secrets (32 characters minimum). Without it,
  // two-factor authentication cannot be turned on in production (in development, a local key
  // is derived automatically). NEVER change it: existing 2FA setups would become unreadable.
  TWO_FACTOR_ENCRYPTION_KEY: z.string().min(32, 'must be at least 32 characters long').optional(),
});

// Docker Compose passes undefined variables as an empty string (`${VAR:-}`):
// treat them as missing so optional values stay optional.
const rawEnv = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));

const parsed = EnvSchema.safeParse(rawEnv);

if (!parsed.success) {
  console.error(
    '❌ Invalid configuration in the environment variables:',
    z.prettifyError(parsed.error),
  );
  process.exit(1);
}

export const env = parsed.data;
