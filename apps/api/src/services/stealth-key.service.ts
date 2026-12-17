import { UserError } from '../config/publicError.js';
import { db, schema } from '../db/index.js';
import type { AuthUser } from '@kzzt/shared';
import { eq } from 'drizzle-orm';

import crypto from 'crypto';
import { AuthService, decryptStealthKey, encryptStealthKey, toAuthUser } from './auth.service.js';

/** The stealth scrambling key, stored encrypted and only revealed with the account password. */
export class StealthKeyService {
  /**
   * Reveals the stealth key in plain text after checking the account password
   */
  static async revealStealthKey(
    userId: string,
    currentPassword: string,
  ): Promise<{ stealthKey: string | null }> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      throw new UserError('Utilisateur introuvable.');
    }

    const isValid = await AuthService.verifyPassword(user.passwordHash, currentPassword);
    if (!isValid) {
      throw new UserError('Mot de passe du compte incorrect.');
    }

    if (!user.stealthKeyEncrypted) {
      return { stealthKey: null };
    }

    try {
      const decrypted = decryptStealthKey(user.stealthKeyEncrypted);
      return { stealthKey: decrypted };
    } catch {
      throw new UserError('Impossible de déchiffrer la clé furtive.');
    }
  }

  /**
   * Sets, updates or removes the stealth key (max 25 characters)
   */
  static async setStealthKey(
    userId: string,
    currentPassword: string,
    stealthKey?: string | null,
  ): Promise<{ success: boolean; user: AuthUser; message: string }> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      throw new UserError('Utilisateur introuvable.');
    }

    const isValid = await AuthService.verifyPassword(user.passwordHash, currentPassword);
    if (!isValid) {
      throw new UserError('Mot de passe du compte incorrect.');
    }

    const trimmedKey = stealthKey?.trim() ?? '';
    let updatedEncrypted: string | null = null;
    let updatedHash: string | null = null;

    if (trimmedKey.length > 0) {
      if (trimmedKey.length > 25) {
        throw new UserError('La clé de déchiffrement ne peut excéder 25 caractères.');
      }
      updatedEncrypted = encryptStealthKey(trimmedKey);
      updatedHash = crypto.createHash('sha256').update(trimmedKey).digest('hex');
    }

    const [updatedUser] = await db
      .update(schema.users)
      .set({
        stealthKeyEncrypted: updatedEncrypted,
        stealthKeyHash: updatedHash,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, userId))
      .returning();

    if (!updatedUser) {
      throw new UserError("Impossible de mettre à jour l'utilisateur.");
    }

    return {
      success: true,
      user: toAuthUser(updatedUser),
      message:
        trimmedKey.length > 0
          ? 'Clé du protocole de brouillage configurée avec succès.'
          : 'Protocole de brouillage désactivé.',
    };
  }
}
