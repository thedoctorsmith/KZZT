import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db, schema } from '../db/index.js';
import { env } from '../config/env.js';
import { AuthService, type SignInDevice } from './auth.service.js';
import { MailService } from './mail.service.js';
import { SessionService } from './session.service.js';
import { FailureCounter } from './failure-counter.js';
import { SecurityAlertService } from './security-alert.service.js';
import { buildOtpAuthUri, generateTotpSecret, verifyTotp } from './totp.js';
import { UserError } from '../config/publicError.js';

const BACKUP_CODE_COUNT = 10;
const BACKUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, easy to mix up
const CHALLENGE_TTL = '5m';
const CHALLENGE_MAX_ATTEMPTS = 5;

/** Attempts left per sign-in challenge (challenge id → failed attempts) */
/** Wrong codes per account, across all challenges: 10 within 1 h → 2FA sign-in refused for 15 min. */
const accountFailures = new FailureCounter(10, 60 * 60 * 1000, 15 * 60 * 1000);

// Sign-in from an unknown device without 2FA: a 6-digit code sent by e-mail (challenge id → code hash)
// shortcut: process memory (single-instance API); move to Redis if the API ever runs as several processes.
const EMAIL_CHALLENGE_TTL = '10m';
const emailCodes = new Map<string, { hash: string; expiresAt: number }>();
/** Codes sent per account: 5 within 15 min, then refused for 15 min (no e-mail flood with a stolen password). */
const emailCodeSends = new FailureCounter(5, 15 * 60 * 1000, 15 * 60 * 1000);

const challengeFailures = new Map<
  string,
  { count: number; expiresAt: number; consumed?: boolean }
>();

/**
 * Two-factor authentication (TOTP): set up with a QR code, backup codes, two-step sign-in.
 */
export class TwoFactorService {
  // ---------- Chiffrement ----------

  /** Dedicated AES-256 key. In production, TWO_FACTOR_ENCRYPTION_KEY is required to turn on 2FA. */
  private static getKey(): Buffer {
    if (env.TWO_FACTOR_ENCRYPTION_KEY) {
      return crypto
        .createHash('sha256')
        .update(`kzzt-2fa-v1:${env.TWO_FACTOR_ENCRYPTION_KEY}`)
        .digest();
    }
    if (env.NODE_ENV === 'production') {
      throw new UserError("La double authentification n'est pas encore disponible sur ce serveur.");
    }
    // Local development only: derived key, stable as long as the local JWT secret does not change
    return crypto.createHash('sha256').update(`kzzt-2fa-dev:${env.JWT_ACCESS_SECRET}`).digest();
  }

  private static encrypt(plain: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.getKey(), iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
  }

  private static decrypt(payload: string): string {
    const raw = Buffer.from(payload, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.getKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  }

  /** Hash of a backup code, tied to the server key (a copy of the database alone is not enough to recover them). */
  private static hashBackupCode(code: string): string {
    const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return crypto.createHmac('sha256', this.getKey()).update(`backup:${normalized}`).digest('hex');
  }

  private static generateBackupCode(): string {
    const bytes = crypto.randomBytes(8);
    const chars = [...bytes]
      .map((b) => BACKUP_CODE_ALPHABET[b % BACKUP_CODE_ALPHABET.length])
      .join('');
    return `${chars.slice(0, 4)}-${chars.slice(4)}`;
  }

  private static async replaceBackupCodes(userId: string): Promise<string[]> {
    const codes = Array.from({ length: BACKUP_CODE_COUNT }, () => this.generateBackupCode());
    await db.transaction(async (tx) => {
      await tx
        .delete(schema.twoFactorBackupCodes)
        .where(eq(schema.twoFactorBackupCodes.userId, userId));
      await tx
        .insert(schema.twoFactorBackupCodes)
        .values(codes.map((c) => ({ userId, codeHash: this.hashBackupCode(c) })));
    });
    return codes;
  }

  // ---------- Checking a code ----------

  /**
   * Checks an authenticator code (6 digits, refused if already used) or a backup code (single use).
   */
  private static async consumeCode(
    user: typeof schema.users.$inferSelect,
    rawCode: string,
  ): Promise<'TOTP' | 'BACKUP' | null> {
    if (!user.twoFactorSecretEncrypted) return null;
    const code = (rawCode || '').trim();

    if (/^\d{3}\s?\d{3}$/.test(code)) {
      const step = verifyTotp(this.decrypt(user.twoFactorSecretEncrypted), code.replace(/\s/g, ''));
      if (step === null) return null;
      // Atomic update: a code (one time step) can only be used once, even concurrently
      const [accepted] = await db
        .update(schema.users)
        .set({ twoFactorLastStep: step })
        .where(
          and(
            eq(schema.users.id, user.id),
            sql`(${schema.users.twoFactorLastStep} IS NULL OR ${schema.users.twoFactorLastStep} < ${step})`,
          ),
        )
        .returning({ id: schema.users.id });
      return accepted ? 'TOTP' : null;
    }

    const [used] = await db
      .update(schema.twoFactorBackupCodes)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(schema.twoFactorBackupCodes.userId, user.id),
          eq(schema.twoFactorBackupCodes.codeHash, this.hashBackupCode(code)),
          isNull(schema.twoFactorBackupCodes.usedAt),
        ),
      )
      .returning({ id: schema.twoFactorBackupCodes.id });
    return used ? 'BACKUP' : null;
  }

  // ---------- Management by the user ----------

  static async getStatus(userId: string) {
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
    if (!user) throw new UserError('Utilisateur introuvable.');
    const [remaining] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.twoFactorBackupCodes)
      .where(
        and(
          eq(schema.twoFactorBackupCodes.userId, userId),
          isNull(schema.twoFactorBackupCodes.usedAt),
        ),
      );
    return {
      enabled: Boolean(user.twoFactorEnabledAt),
      enabledAt: user.twoFactorEnabledAt ? user.twoFactorEnabledAt.toISOString() : null,
      backupCodesRemaining: user.twoFactorEnabledAt ? (remaining?.count ?? 0) : 0,
    };
  }

  /** Step 1: password checked → new (pending) secret + QR code to scan. */
  static async startSetup(userId: string, currentPassword: string) {
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
    if (!user) throw new UserError('Utilisateur introuvable.');
    if (user.twoFactorEnabledAt)
      throw new UserError('La double authentification est déjà activée.');
    if (!(await AuthService.verifyPassword(user.passwordHash, currentPassword || ''))) {
      throw new UserError('Le mot de passe actuel est incorrect.');
    }

    const secret = generateTotpSecret();
    await db
      .update(schema.users)
      .set({ twoFactorPendingSecretEncrypted: this.encrypt(secret) })
      .where(eq(schema.users.id, userId));

    const otpauthUri = buildOtpAuthUri(secret, `${user.username}#${user.discriminator}`);
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 240,
    });
    // Key shown in groups of 4 for manual entry
    return { secret: secret.replace(/(.{4})/g, '$1 ').trim(), otpauthUri, qrCodeDataUrl };
  }

  /** Step 2: first correct code → 2FA on, backup codes generated, other sessions signed out. */
  static async confirmSetup(userId: string, code: string, currentRefreshToken?: string) {
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
    if (!user) throw new UserError('Utilisateur introuvable.');
    if (user.twoFactorEnabledAt)
      throw new UserError('La double authentification est déjà activée.');
    if (!user.twoFactorPendingSecretEncrypted)
      throw new UserError("Recommencez l'activation : aucun QR code en attente.");

    const step = verifyTotp(this.decrypt(user.twoFactorPendingSecretEncrypted), code);
    if (step === null)
      throw new UserError("Code incorrect. Vérifiez l'heure de votre téléphone et réessayez.");

    await db
      .update(schema.users)
      .set({
        twoFactorSecretEncrypted: user.twoFactorPendingSecretEncrypted,
        twoFactorPendingSecretEncrypted: null,
        twoFactorEnabledAt: new Date(),
        twoFactorLastStep: step,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, userId));
    const backupCodes = await this.replaceBackupCodes(userId);
    await this.revokeOtherSessions(userId, currentRefreshToken);
    MailService.sendSecurityNotice(user.email, user.username, 'DOUBLE AUTHENTIFICATION ACTIVÉE', [
      'La double authentification vient d’être activée sur votre compte KZZT. Un code de votre application sera désormais demandé à chaque connexion.',
      'Vos autres appareils ont été déconnectés.',
    ]).catch(() => {});
    return { success: true, backupCodes };
  }

  static async disable(
    userId: string,
    currentPassword: string,
    code: string,
    currentRefreshToken?: string,
  ) {
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
    if (!user) throw new UserError('Utilisateur introuvable.');
    if (!user.twoFactorEnabledAt)
      throw new UserError("La double authentification n'est pas activée.");
    if (!(await AuthService.verifyPassword(user.passwordHash, currentPassword || ''))) {
      throw new UserError('Le mot de passe actuel est incorrect.');
    }
    if (!(await this.consumeCode(user, code)))
      throw new UserError('Code de vérification ou code de secours incorrect.');

    await this.clear(userId);
    await this.revokeOtherSessions(userId, currentRefreshToken);
    MailService.sendSecurityNotice(
      user.email,
      user.username,
      'DOUBLE AUTHENTIFICATION DÉSACTIVÉE',
      [
        'La double authentification vient d’être désactivée sur votre compte KZZT.',
        'Si vous n’êtes pas à l’origine de cette action, changez immédiatement votre mot de passe et contactez l’administrateur.',
      ],
    ).catch(() => {});
    return { success: true };
  }

  static async regenerateBackupCodes(userId: string, code: string) {
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
    if (!user?.twoFactorEnabledAt)
      throw new UserError("La double authentification n'est pas activée.");
    if ((await this.consumeCode(user, code)) !== 'TOTP') {
      throw new UserError(
        "Code incorrect : utilisez un code de votre application d'authentification.",
      );
    }
    return { success: true, backupCodes: await this.replaceBackupCodes(userId) };
  }

  /** Reset by the administrator (phone and backup codes lost). */
  static async adminReset(targetId: string) {
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, targetId) });
    if (!user || user.deletedAt) throw new UserError('Utilisateur introuvable.');
    if (!user.twoFactorEnabledAt)
      throw new UserError("La double authentification n'est pas activée sur ce compte.");
    await this.clear(targetId);
    await SessionService.revoke(targetId);
    MailService.sendSecurityNotice(
      user.email,
      user.username,
      'DOUBLE AUTHENTIFICATION RÉINITIALISÉE',
      [
        'L’administrateur de KZZT a désactivé la double authentification de votre compte, à votre demande.',
        'Pensez à la réactiver depuis Paramètres > Compte & Sécurité. Si vous n’avez rien demandé, contactez l’administrateur.',
      ],
    ).catch(() => {});
    return { success: true };
  }

  /** Erases every trace of 2FA from an account (turned off, reset, account deleted). */
  static async clear(userId: string) {
    await db
      .update(schema.users)
      .set({
        twoFactorSecretEncrypted: null,
        twoFactorPendingSecretEncrypted: null,
        twoFactorEnabledAt: null,
        twoFactorLastStep: null,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, userId));
    await db
      .delete(schema.twoFactorBackupCodes)
      .where(eq(schema.twoFactorBackupCodes.userId, userId));
  }

  private static async revokeOtherSessions(userId: string, currentRefreshToken?: string) {
    await SessionService.revoke(userId, {
      keep: await SessionService.sessionIdOfRefreshToken(currentRefreshToken),
    });
  }

  // ---------- Two-step sign-in ----------

  /** Signed challenge (5 min) handed out after a correct password, exchanged for a session with a code. */
  static createLoginChallenge(userId: string): string {
    return jwt.sign(
      { sub: userId, purpose: '2fa-login', jti: crypto.randomUUID() },
      env.JWT_ACCESS_SECRET,
      {
        expiresIn: CHALLENGE_TTL,
      },
    );
  }

  /**
   * Unknown device and no authenticator app: e-mails a 6-digit code and hands out a challenge bound
   * to this device (its cookie id), exchanged for a session by completeLogin.
   */
  static async startEmailChallenge(
    user: typeof schema.users.$inferSelect,
    device: SignInDevice,
  ): Promise<string> {
    if (emailCodeSends.isBlocked(user.id)) {
      throw new UserError('Trop de codes envoyés : réessayez dans 15 minutes.');
    }
    emailCodeSends.fail(user.id);

    const jti = crypto.randomUUID();
    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const now = Date.now();
    for (const [key, entry] of emailCodes) if (entry.expiresAt < now) emailCodes.delete(key);
    emailCodes.set(jti, {
      hash: crypto.createHash('sha256').update(code).digest('hex'),
      expiresAt: now + 10 * 60 * 1000,
    });

    if (env.NODE_ENV !== 'production')
      console.log(`🔑 [DEV] Code de connexion ${user.email} : ${code}`);
    void MailService.sendSecurityNotice(user.email, user.username, `CODE DE CONNEXION : ${code}`, [
      `Une connexion à votre compte KZZT est demandée depuis un appareil inconnu : ${device.label}. Saisissez ce code pour la valider : ${code}`,
      'Il est valable 10 minutes. Si vous n’êtes pas à l’origine de cette demande, quelqu’un connaît votre mot de passe : changez-le dans Paramètres › Compte & Sécurité.',
    ]).catch(() => {});

    return jwt.sign(
      { sub: user.id, purpose: '2fa-login', method: 'email', dk: device.key, jti },
      env.JWT_ACCESS_SECRET,
      { expiresIn: EMAIL_CHALLENGE_TTL },
    );
  }

  /** E-mailed code of a challenge: single use, compared in constant time. */
  private static consumeEmailCode(jti: string, code: string): boolean {
    const entry = emailCodes.get(jti);
    if (!entry || entry.expiresAt < Date.now()) return false;
    const given = crypto.createHash('sha256').update(code.trim()).digest();
    if (!crypto.timingSafeEqual(given, Buffer.from(entry.hash, 'hex'))) return false;
    emailCodes.delete(jti);
    return true;
  }

  static async completeLogin(
    challengeToken: string,
    code: string,
    ip: string | undefined,
    device: SignInDevice,
  ) {
    let payload: {
      sub: string;
      purpose?: string;
      method?: string;
      dk?: string;
      jti?: string;
      exp?: number;
    };
    try {
      payload = jwt.verify(challengeToken, env.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
      }) as typeof payload;
    } catch {
      throw new UserError('Délai dépassé : reconnectez-vous avec votre mot de passe.');
    }
    if (payload.purpose !== '2fa-login' || !payload.jti)
      throw new UserError('Défi de connexion invalide.');
    const byEmail = payload.method === 'email';
    // An e-mailed code only opens a session on the device that asked for it
    if (byEmail && payload.dk !== device.key) throw new UserError('Défi de connexion invalide.');

    const now = Date.now();
    for (const [key, entry] of challengeFailures)
      if (entry.expiresAt < now) challengeFailures.delete(key);
    const failures = challengeFailures.get(payload.jti);
    if (failures?.consumed) {
      throw new UserError(
        'Cette étape de connexion a déjà été utilisée : reconnectez-vous avec votre mot de passe.',
      );
    }
    if (failures && failures.count >= CHALLENGE_MAX_ATTEMPTS) {
      throw new UserError('Trop de codes incorrects : reconnectez-vous avec votre mot de passe.');
    }

    if (accountFailures.isBlocked(payload.sub)) {
      throw new UserError('Trop de codes incorrects sur ce compte. Réessaie dans 15 minutes.');
    }

    const user = await db.query.users.findFirst({ where: eq(schema.users.id, payload.sub) });
    if (!user || user.deletedAt || (!byEmail && !user.twoFactorEnabledAt))
      throw new UserError('Défi de connexion invalide.');

    const method = byEmail
      ? this.consumeEmailCode(payload.jti, code) && 'EMAIL'
      : await this.consumeCode(user, code);
    if (!method) {
      if (accountFailures.fail(payload.sub)) {
        void SecurityAlertService.notify(
          `2fa-lockout:${user.id}`,
          `10 codes de connexion faux en 1 h sur ${user.username}#${user.discriminator}${user.isAdmin ? ' (ADMIN)' : ''}, dernière IP ${ip ?? 'inconnue'} : quelqu'un connaît son mot de passe. Double authentification du compte bloquée 15 min.`,
        );
      }
      const count = (failures?.count ?? 0) + 1;
      challengeFailures.set(payload.jti, {
        count,
        expiresAt: (payload.exp ?? now / 1000 + 300) * 1000,
      });
      const remaining = CHALLENGE_MAX_ATTEMPTS - count;
      throw new UserError(
        remaining > 0
          ? `Code incorrect (${remaining} ${remaining > 1 ? 'essais restants' : 'essai restant'}).`
          : 'Trop de codes incorrects : reconnectez-vous avec votre mot de passe.',
      );
    }
    accountFailures.reset(payload.sub);
    // Challenge consumed: it can no longer be used
    challengeFailures.set(payload.jti, {
      count: CHALLENGE_MAX_ATTEMPTS,
      consumed: true,
      expiresAt: (payload.exp ?? now / 1000 + 300) * 1000,
    });

    // The e-mailed code already told the owner about this device: no second "new sign-in" e-mail
    const session = await AuthService.createSession(
      user,
      ip,
      byEmail ? 'mot de passe + code e-mail' : 'mot de passe + double authentification',
      device,
      { alertNewDevice: !byEmail },
    );
    return { ...session, usedBackupCode: method === 'BACKUP' };
  }
}
