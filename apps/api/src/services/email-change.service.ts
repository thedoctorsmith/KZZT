import { UserError } from '../config/publicError.js';
import { db, schema } from '../db/index.js';
import { redis } from '../redis/index.js';
import { InvitePolicyService } from './invite-policy.service.js';
import { MailService } from './mail.service.js';
import type { AuthUser } from '@kzzt/shared';
import { and, eq, ne, sql } from 'drizzle-orm';

import crypto from 'crypto';
import { AuthService, toAuthUser } from './auth.service.js';

/** Changing the e-mail address: a code to the current address, then a code to the new one. */
export class EmailChangeService {
  // ==========================================
  // Email address change
  // ==========================================
  private static emailChangeStore = new Map<
    string,
    {
      userId: string;
      currentEmail: string;
      code: string;
      expiresAt: number;
      attempts: number;
      verificationToken?: string;
      tokenExpiresAt?: number;
      // "New address" step: a code is sent to the requested address, which is only applied once proven
      pendingEmail?: string;
      newCode?: string;
      newCodeAttempts?: number;
    }
  >();

  private static async getEmailChangeRecord(userId: string) {
    const memory = this.emailChangeStore.get(userId);
    if (memory && memory.expiresAt > Date.now()) {
      return memory;
    }
    try {
      if (redis.status === 'ready') {
        const raw = await redis.get(`email_change:${userId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.expiresAt > Date.now()) {
            this.emailChangeStore.set(userId, parsed);
            return parsed;
          }
        }
      }
    } catch {}
    return null;
  }

  private static async saveEmailChangeRecord(userId: string, data: any) {
    this.emailChangeStore.set(userId, data);
    try {
      if (redis.status === 'ready') {
        const ttl = Math.max(1, Math.floor((data.expiresAt - Date.now()) / 1000));
        await redis.set(`email_change:${userId}`, JSON.stringify(data), 'EX', ttl);
      }
    } catch {}
  }

  private static async deleteEmailChangeRecord(userId: string) {
    this.emailChangeStore.delete(userId);
    try {
      if (redis.status === 'ready') {
        await redis.del(`email_change:${userId}`);
      }
    } catch {}
  }

  private static generate6CharCode(): string {
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      const byte = bytes[i] ?? 0;
      code += chars[byte % chars.length];
    }
    return code;
  }

  /**
   * Step 1: request a 6-character verification code to change the email address
   */
  static async requestEmailChangeCode(
    userId: string,
  ): Promise<{ success: boolean; message: string; email: string }> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      throw new UserError('Utilisateur introuvable.');
    }

    const code = this.generate6CharCode();
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes

    await this.saveEmailChangeRecord(userId, {
      userId,
      currentEmail: user.email,
      code,
      expiresAt,
      attempts: 0,
    });

    try {
      await MailService.sendEmailChangeVerificationCode(user.email, user.username, code);
    } catch (mailErr) {
      console.error("❌ Erreur lors de l'envoi du code de modification d'e-mail :", mailErr);
      throw new UserError(
        "Impossible d'envoyer le code par e-mail. Vérifiez votre configuration de messagerie.",
        503,
        { cause: mailErr },
      );
    }

    return {
      success: true,
      message: `Code de vérification transmis avec succès à ${user.email}.`,
      email: user.email,
    };
  }

  /**
   * Step 2: check the 6-character code entered by the user
   */
  static async verifyEmailChangeCode(
    userId: string,
    rawCode: string,
  ): Promise<{ success: boolean; verificationToken: string; message: string }> {
    const code = (rawCode || '').trim().toUpperCase();
    if (code.length !== 6) {
      throw new UserError('Le code de vérification doit comporter exactement 6 caractères.');
    }

    const record = await this.getEmailChangeRecord(userId);
    if (!record || record.expiresAt < Date.now()) {
      throw new UserError(
        'Le code a expiré ou aucune demande n’est active. Veuillez redemander un code.',
      );
    }

    if (record.attempts >= 5) {
      await this.deleteEmailChangeRecord(userId);
      throw new UserError(
        'Trop de tentatives erronées. Veuillez générer un nouveau code de sécurité.',
      );
    }

    if (record.code !== code) {
      record.attempts += 1;
      await this.saveEmailChangeRecord(userId, record);
      const remaining = 5 - record.attempts;
      throw new UserError(
        `Code de vérification incorrect. (${remaining} ${remaining > 1 ? 'tentatives restantes' : 'tentative restante'})`,
      );
    }

    // Valid code: create a temporary confirmation token
    const verificationToken = crypto.randomBytes(32).toString('hex');
    record.verificationToken = verificationToken;
    record.tokenExpiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes to finish
    await this.saveEmailChangeRecord(userId, record);

    return {
      success: true,
      verificationToken,
      message: 'Code validé. Vous pouvez désormais saisir votre nouvelle adresse e-mail.',
    };
  }

  /**
   * Step 3: new address entered: check the password, then send a code to that address.
   * Nothing changes in the database until the user proves they receive it (step 4).
   * Calling this step again sends a new code (and invalidates the previous one).
   */
  static async requestNewEmailCode(
    userId: string,
    verificationToken: string,
    rawNewEmail: string,
    currentPassword: string,
  ): Promise<{ success: boolean; pendingEmail: string; message: string }> {
    const cleanEmail = (rawNewEmail || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      throw new UserError('Veuillez fournir une adresse e-mail valide.');
    }

    if (!currentPassword) {
      throw new UserError(
        'Veuillez renseigner votre mot de passe actuel pour valider cette opération.',
      );
    }

    const record = await this.getEmailChangeRecord(userId);
    if (!record || !record.verificationToken || record.verificationToken !== verificationToken) {
      throw new UserError(
        'Session de vérification invalide ou expirée. Veuillez redemander un code.',
      );
    }

    if (!record.tokenExpiresAt || record.tokenExpiresAt < Date.now()) {
      await this.deleteEmailChangeRecord(userId);
      throw new UserError('La session de vérification a expiré. Veuillez redemander un code.');
    }

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      throw new UserError('Utilisateur introuvable.');
    }

    if (cleanEmail === user.email.toLowerCase()) {
      throw new UserError('La nouvelle adresse e-mail est identique à votre adresse actuelle.');
    }
    InvitePolicyService.assertNotDisposable(cleanEmail);

    // Strict check of the current password
    const isPasswordValid = await AuthService.verifyPassword(user.passwordHash, currentPassword);
    if (!isPasswordValid) {
      throw new UserError('Le mot de passe actuel est incorrect.');
    }

    await this.assertEmailAvailable(cleanEmail, userId);

    const newCode = this.generate6CharCode();
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes to enter the code received
    record.pendingEmail = cleanEmail;
    record.newCode = newCode;
    record.newCodeAttempts = 0;
    record.expiresAt = expiresAt;
    record.tokenExpiresAt = expiresAt;
    await this.saveEmailChangeRecord(userId, record);

    try {
      await MailService.sendEmailChangeVerificationCode(cleanEmail, user.username, newCode, 'new');
    } catch (mailErr) {
      console.error("❌ Erreur lors de l'envoi du code à la nouvelle adresse e-mail :", mailErr);
      throw new UserError(
        "Impossible d'envoyer le code à cette adresse e-mail. Vérifiez-la et réessayez.",
        503,
        { cause: mailErr },
      );
    }

    return {
      success: true,
      pendingEmail: cleanEmail,
      message: `Code de vérification transmis à ${cleanEmail}.`,
    };
  }

  /**
   * Step 4: check the code received at the new address, then apply the change for good
   */
  static async verifyNewEmailCode(
    userId: string,
    rawCode: string,
  ): Promise<{ success: boolean; user: AuthUser; message: string }> {
    const code = (rawCode || '').trim().toUpperCase();
    if (code.length !== 6) {
      throw new UserError('Le code de vérification doit comporter exactement 6 caractères.');
    }

    const record = await this.getEmailChangeRecord(userId);
    if (!record || !record.pendingEmail || !record.newCode || record.expiresAt < Date.now()) {
      throw new UserError(
        'Le code a expiré ou aucune demande n’est active. Veuillez recommencer la procédure.',
      );
    }

    const attempts = record.newCodeAttempts ?? 0;
    if (attempts >= 5) {
      await this.deleteEmailChangeRecord(userId);
      throw new UserError('Trop de tentatives erronées. Veuillez recommencer la procédure.');
    }

    if (record.newCode !== code) {
      record.newCodeAttempts = attempts + 1;
      await this.saveEmailChangeRecord(userId, record);
      const remaining = 5 - record.newCodeAttempts;
      throw new UserError(
        `Code de vérification incorrect. (${remaining} ${remaining > 1 ? 'tentatives restantes' : 'tentative restante'})`,
      );
    }

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      throw new UserError('Utilisateur introuvable.');
    }

    const cleanEmail = record.pendingEmail;
    // The address may have been taken between sending the code and entering it
    await this.assertEmailAvailable(cleanEmail, userId);

    const oldEmail = user.email;

    const [updated] = await db
      .update(schema.users)
      .set({
        email: cleanEmail,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, userId))
      .returning();

    if (!updated) {
      throw new UserError("Impossible de mettre à jour l'adresse e-mail.");
    }

    await this.deleteEmailChangeRecord(userId);

    // Security notice sent to the old inbox
    try {
      await MailService.sendEmailChangedNotification(oldEmail, user.username, cleanEmail);
    } catch {}

    return {
      success: true,
      user: toAuthUser(updated),
      message: 'Votre adresse e-mail a été modifiée avec succès.',
    };
  }

  private static async assertEmailAvailable(cleanEmail: string, userId: string) {
    const existing = await db.query.users.findFirst({
      where: and(eq(sql`LOWER(${schema.users.email})`, cleanEmail), ne(schema.users.id, userId)),
    });

    if (existing) {
      throw new UserError('Cette adresse e-mail est déjà utilisée par un autre utilisateur.');
    }
  }
}
