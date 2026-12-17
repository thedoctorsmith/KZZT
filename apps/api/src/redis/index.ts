import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  lazyConnect: true,
  retryStrategy(times) {
    // Bounded exponential retry
    return Math.min(times * 200, 3000);
  },
});

let hasWarned = false;

redis.on('connect', () => {
  hasWarned = false;
  console.log('✅ Connecté au cache Redis');
});

redis.on('error', (err) => {
  if (!hasWarned) {
    hasWarned = true;
    console.warn(
      `⚠️ Redis non accessible (${err.message || 'connection refused'}). Le serveur continue en mode sans cache. Lancez "pnpm docker:up" pour l'activer.`,
    );
  }
});
