import { env } from './env.js';

/**
 * Allowed origins (HTTP CORS and Socket.IO): public domain (CLIENT_URL, derived from
 * PUBLIC_DOMAIN in production), old domain during a transition (LEGACY_DOMAIN),
 * local network access, development and the Tauri desktop app.
 */
export const ALLOWED_ORIGINS = new Set([
  env.CLIENT_URL,
  'http://localhost:1420',
  'http://localhost:5173',
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
  ...(env.LEGACY_DOMAIN ? [`https://${env.LEGACY_DOMAIN}`] : []),
]);
