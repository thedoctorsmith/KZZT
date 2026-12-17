import { env } from '../config/env.js';
import { UserError } from '../config/publicError.js';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 8000;

/**
 * Cloudflare Turnstile CAPTCHA: protects the public forms that send emails
 * (sign-up, forgotten password) against bots.
 */
export class CaptchaService {
  /** Only active when both keys are configured (off in development by default). */
  static isEnabled(): boolean {
    return Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);
  }

  /** Public key sent to the front end to show the widget (null = CAPTCHA disabled). */
  static getPublicSiteKey(): string | null {
    return this.isEnabled() ? env.TURNSTILE_SITE_KEY! : null;
  }

  /**
   * Checks a token with Cloudflare. Throws a readable error if the check fails.
   * If Cloudflare is unavailable, the request is refused (fail closed).
   */
  static async assertValid(token: string | undefined | null, remoteIp?: string): Promise<void> {
    if (!this.isEnabled()) return;

    if (!token || typeof token !== 'string' || token.length > 2048) {
      throw new UserError(
        'Vérification anti-robot requise. Veuillez compléter le contrôle de sécurité.',
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);
    try {
      const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY!, response: token });
      if (remoteIp) body.append('remoteip', remoteIp);

      const res = await fetch(SITEVERIFY_URL, { method: 'POST', body, signal: controller.signal });
      const result = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };

      if (!result.success) {
        const codes = result['error-codes'] ?? [];
        if (codes.includes('timeout-or-duplicate')) {
          throw new UserError(
            'Le contrôle anti-robot a expiré. Veuillez le refaire puis réessayer.',
          );
        }
        if (codes.some((c) => c.includes('secret'))) {
          console.error(
            '❌ [CAPTCHA] Clé secrète Turnstile refusée par Cloudflare :',
            codes.join(', '),
          );
        }
        throw new UserError('Échec de la vérification anti-robot. Veuillez réessayer.');
      }
    } catch (err) {
      if ((err instanceof Error && err.name === 'AbortError') || err instanceof TypeError) {
        console.error('[CAPTCHA] Turnstile unreachable:', err);
        throw new UserError(
          'Vérification anti-robot momentanément indisponible. Réessayez dans un instant.',
          503,
          { cause: err },
        );
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }
}
