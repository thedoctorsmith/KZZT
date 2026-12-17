import { env } from '../config/env.js';
import { redis } from '../redis/index.js';

const THROTTLE_MS = 60 * 60 * 1000;
const lastSent = new Map<string, number>();

/**
 * Alerts for the platform administrator (security, reports, sign-up waves), sent on Telegram
 * (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID). Without them, the alert only stays in the logs.
 * The same alert (`key`) goes out at most once per hour, so the phone is not flooded during an attack.
 */
export class SecurityAlertService {
  static async notify(key: string, text: string): Promise<void> {
    const now = Date.now();
    if ((lastSent.get(key) ?? 0) > now - THROTTLE_MS) return;
    lastSent.set(key, now);
    if (lastSent.size > 1000)
      for (const [k, t] of lastSent) if (t <= now - THROTTLE_MS) lastSent.delete(k);

    console.warn(`🚨 Alerte de sécurité : ${text}`);
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
    try {
      // Plain text (no parse_mode): an email or a name chosen by an attacker cannot format anything
      const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text: `KZZT · ${text}`,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) console.error(`❌ Alerte Telegram refusée (HTTP ${res.status})`);
    } catch (err) {
      console.error('❌ Alerte Telegram impossible :', (err as Error).message);
    }
  }

  /** Sign-in to an admin account from an IP address never seen for that account (remembered 1 year in Redis). */
  static async adminLogin(
    user: { id: string; username: string; discriminator: string },
    ip: string,
    via: string,
  ): Promise<void> {
    let isNew = true;
    try {
      const key = `admin_ips:${user.id}`;
      isNew = (await redis.sadd(key, ip)) === 1;
      await redis.expire(key, 365 * 24 * 3600);
    } catch {
      // Redis unavailable: one alert too many beats an admin sign-in going unnoticed
    }
    if (!isNew) return;
    await this.notify(
      `admin-login:${user.id}:${ip}`,
      `Connexion au compte admin ${user.username}#${user.discriminator} depuis une nouvelle adresse IP : ${ip} (${via}). Si ce n'est pas toi : suspends le compte et change son mot de passe (fiche incident du registre).`,
    );
  }
}
