import { InvitePolicyService, REGISTRATIONS_CLOSED_MESSAGE } from './invite-policy.service.js';
import { isOwnUploadUrl } from './message-payload.js';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { eq, and, or, sql, ne, desc } from 'drizzle-orm';
import { db, schema } from '../db/index.js';
import { env } from '../config/env.js';
import { MailService } from './mail.service.js';
import { CaptchaService } from './captcha.service.js';
import { SecurityAlertService } from './security-alert.service.js';
import { FailureCounter } from './failure-counter.js';
import { getIO } from '../socket/index.js';
import { SessionService } from './session.service.js';
import { LEGAL_VERSION, type RegisterInput, type LoginInput, type AuthUser } from '@kzzt/shared';
import { publicMessage, UserError } from '../config/publicError.js';

export interface TokenPayload {
  sub: string;
  username: string;
  email: string;
  isAdmin?: boolean;
  // Session (device) the token belongs to; absent from tokens issued before sessions existed
  sid?: string;
}

/** Device opening a session: readable label and hash of its random cookie id (see routes/auth.ts). */
export interface SignInDevice {
  label: string;
  key: string;
}

/** Rejects an acceptance for any version other than the current one (page opened before an update). */
export function assertCurrentLegalVersion(version: string | undefined): void {
  if (version !== LEGAL_VERSION) {
    throw new UserError(
      'Les conditions d’utilisation ont été mises à jour : rechargez la page pour lire la nouvelle version.',
    );
  }
}

export function toAuthUser(user: typeof schema.users.$inferSelect): AuthUser {
  return {
    id: user.id,
    username: user.username,
    discriminator: user.discriminator || '0001',
    email: user.email,
    avatarUrl: user.avatarUrl,
    isAdmin: Boolean(user.isAdmin),
    createdAt: user.createdAt.toISOString(),
    hasStealthKey: Boolean(user.stealthKeyHash),
    stealthKeyHash: user.stealthKeyHash || null,
    twoFactorEnabled: Boolean(user.twoFactorEnabledAt),
    legalAcceptedVersion: user.legalAcceptedVersion ?? null,
    dmPolicy: user.dmPolicy,
  };
}

/** AES-256 key derived from a server secret (STEALTH_KEY_SECRET, or JWT_ACCESS_SECRET as a fallback). */
function stealthKeyFromSecret(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret).digest();
}

function getCurrentStealthSecret(): string {
  return env.STEALTH_KEY_SECRET || env.JWT_ACCESS_SECRET;
}

/** Encrypts a stealth key with a given secret (rotation: scripts/rotate-stealth-secret.ts). */
export function encryptStealthKeyWithSecret(text: string, secret: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', stealthKeyFromSecret(secret), iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/** Decrypts a stealth key with a given secret; throws if the secret does not match. */
export function decryptStealthKeyWithSecret(payload: string, secret: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(':');
  if (!ivHex || !tagHex || !dataHex) throw new UserError('Format de clé furtive corrompu');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    stealthKeyFromSecret(secret),
    Buffer.from(ivHex, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

export function encryptStealthKey(text: string): string {
  return encryptStealthKeyWithSecret(text, getCurrentStealthSecret());
}

export function decryptStealthKey(payload: string): string {
  return decryptStealthKeyWithSecret(payload, getCurrentStealthSecret());
}

/** Current suspension (null if the account is not suspended or the suspension has expired). */
export function getActiveSuspension(user: {
  suspendedAt: Date | null;
  suspendedUntil: Date | null;
  suspensionReason: string | null;
}): { until: Date | null; reason: string | null } | null {
  if (!user.suspendedAt) return null;
  if (user.suspendedUntil && user.suspendedUntil <= new Date()) return null;
  return { until: user.suspendedUntil, reason: user.suspensionReason };
}

/** Message shown to a suspended account. */
export function formatSuspensionMessage(suspension: {
  until: Date | null;
  reason: string | null;
}): string {
  const until = suspension.until
    ? ` jusqu'au ${suspension.until.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' })}`
    : ' pour une durée indéterminée';
  return `Votre compte est suspendu${until}.${suspension.reason ? ` Motif : ${suspension.reason}` : ''}`;
}

/** Password failures per email: at the 5th within 15 min, signing in to that account requires the CAPTCHA. */
const loginFailures = new FailureCounter(5, 15 * 60 * 1000, 15 * 60 * 1000);

export class AuthService {
  /** Dummy hash: an unknown email costs as much time as a wrong password (no enumeration). */
  private static dummyHash: Promise<string> | null = null;

  /**
   * Hashes a password with Argon2id (OWASP recommendation)
   */
  static async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16, // 64 MB
      timeCost: 3,
      parallelism: 1,
    });
  }

  /**
   * Verifies a password in constant time
   */
  static async verifyPassword(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  /**
   * Issues a short-lived access token (15 minutes).
   * The client keeps it in memory and renews it with the HttpOnly refresh cookie:
   * a stolen token is only usable for a few minutes.
   */
  static generateAccessToken(user: AuthUser, sessionId?: string): string {
    const payload: TokenPayload = {
      sub: user.id,
      username: user.username,
      email: user.email,
      isAdmin: Boolean(user.isAdmin),
      sid: sessionId,
    };
    return jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: '15m' });
  }

  /**
   * Issues a long-lived refresh token (30 days)
   */
  static generateRefreshToken(userId: string): { token: string; expiresAt: Date } {
    const randomBytes = crypto.randomBytes(40).toString('hex');
    const token = jwt.sign({ sub: userId, nonce: randomBytes }, env.JWT_REFRESH_SECRET, {
      expiresIn: '30d',
    });
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    return { token, expiresAt };
  }

  /**
   * Issues the token pair of a session and persists the refresh token. Without `session`, a new
   * session (new device) starts; with it, the session continues (refresh-token rotation).
   */
  private static async issueTokens(
    authUser: AuthUser,
    deviceLabel: string,
    session?: { id: string; signedInAt: Date },
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const sessionId = session?.id ?? crypto.randomUUID();
    const accessToken = this.generateAccessToken(authUser, sessionId);
    const { token: refreshToken, expiresAt } = this.generateRefreshToken(authUser.id);
    await db.insert(schema.refreshTokens).values({
      userId: authUser.id,
      tokenHash: crypto.createHash('sha256').update(refreshToken).digest('hex'),
      sessionId,
      device: deviceLabel.slice(0, 120),
      signedInAt: session?.signedInAt ?? new Date(),
      expiresAt,
    });
    return { accessToken, refreshToken };
  }

  /**
   * Checks that an access token is valid
   */
  static verifyAccessToken(token: string): TokenPayload | null {
    try {
      const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
      // A special-purpose token (e.g. a two-factor challenge, signed with the same key)
      // is never a session: otherwise the password alone would be enough to bypass 2FA.
      if (typeof payload !== 'object' || !payload.sub || 'purpose' in payload) return null;
      // Device signed out from the account settings: refused at once, not only at expiry
      if (SessionService.isRevoked((payload as TokenPayload).sid)) return null;
      return payload as TokenPayload;
    } catch {
      return null;
    }
  }

  /**
   * Validates an invitation code (server code or secret master code)
   */
  static async validateInvite(rawCode: string) {
    if (!rawCode) {
      throw new UserError("Code d'invitation requis pour initialiser un compte");
    }

    const cleanCode = rawCode
      .trim()
      .replace(/^https?:\/\/[^/]+\/(?:invite\/)?/, '')
      .replace(/^https?:\/\/discord\.gg\//, '');

    // Secret master code (for the administrator / owner)
    if (env.INVITE_MASTER_CODE && cleanCode === env.INVITE_MASTER_CODE) {
      return {
        valid: true,
        isMaster: true,
        serverId: null,
        serverName: 'Réseau Principal KZZT',
        serverIconUrl: null,
        inviterName: 'Architect',
      };
    }

    // Server invitations
    const invite = await db.query.serverInvites.findFirst({
      where: eq(schema.serverInvites.code, cleanCode),
      with: {
        server: {
          with: {
            members: true,
          },
        },
        creator: {
          columns: {
            username: true,
          },
        },
      },
    });

    if (invite) {
      if (invite.expiresAt && invite.expiresAt < new Date()) {
        throw new UserError("Ce lien d'invitation a expiré");
      }

      if (invite.maxUses && invite.maxUses > 0 && invite.uses >= invite.maxUses) {
        throw new UserError("Ce lien d'invitation a atteint son nombre maximal d'utilisations");
      }

      // Open registration and the new-account limit of the member who created the link
      await InvitePolicyService.assertCanRegisterThrough(invite.creatorId);

      return {
        valid: true,
        type: 'SERVER' as const,
        isMaster: false,
        serverId: invite.serverId,
        serverName: invite.server.name,
        serverIconUrl: invite.server.iconUrl,
        inviterName: invite.creator?.username || 'Membre KZZT',
        membersCount: invite.server.members.length,
        inviteId: invite.id,
        inviterId: invite.creatorId,
      };
    }

    // Direct friend invitations
    const friendInvite = await db.query.friendInvites.findFirst({
      where: eq(schema.friendInvites.code, cleanCode),
      with: {
        user: {
          columns: {
            id: true,
            username: true,
            discriminator: true,
            avatarUrl: true,
          },
        },
      },
    });

    if (friendInvite) {
      if (friendInvite.expiresAt && friendInvite.expiresAt < new Date()) {
        throw new UserError("Ce lien d'invitation d'ami a expiré");
      }

      if (
        friendInvite.maxUses &&
        friendInvite.maxUses > 0 &&
        friendInvite.uses >= friendInvite.maxUses
      ) {
        throw new UserError(
          "Ce lien d'invitation d'ami a atteint son nombre maximal d'utilisations",
        );
      }

      await InvitePolicyService.assertCanRegisterThrough(friendInvite.userId);

      return {
        valid: true,
        type: 'FRIEND' as const,
        isMaster: false,
        serverId: null,
        serverName: `Ami(e) direct : @${friendInvite.user.username}`,
        serverIconUrl: friendInvite.user.avatarUrl,
        inviterName: friendInvite.user.username,
        inviterDiscriminator: friendInvite.user.discriminator,
        inviterAvatarUrl: friendInvite.user.avatarUrl,
        inviterId: friendInvite.user.id,
        inviteId: friendInvite.id,
      };
    }

    throw new UserError("Ce lien d'invitation est invalide ou inexistant");
  }

  /**
   * Registers a new user (invitation depending on the registration mode, confirmation email)
   */
  static async register(
    input: RegisterInput,
    ip: string,
  ): Promise<{ message: string; email: string; pollToken?: string }> {
    // The accepted terms and privacy policy must be the current ones
    assertCurrentLegalVersion(input.acceptedLegalVersion);

    // Invitation: required unless registration is open to everyone; the master code passes every check
    const inviteCode = input.inviteCode?.trim();
    const inviteInfo = inviteCode ? await this.validateInvite(inviteCode) : null;
    if (!inviteInfo) {
      const mode = await InvitePolicyService.getMode();
      if (mode === 'closed') throw new UserError(REGISTRATIONS_CLOSED_MESSAGE);
      if (mode === 'invite')
        throw new UserError("Code d'invitation requis pour initialiser un compte");
    }
    if (!inviteInfo?.isMaster)
      await InvitePolicyService.assertCanCreateAccount(input.email.toLowerCase(), ip);

    // Email and username must be unique
    const existingEmail = await db.query.users.findFirst({
      where: eq(schema.users.email, input.email.toLowerCase()),
    });
    if (existingEmail) {
      throw new UserError('Cet email est déjà utilisé');
    }

    const cleanUsername = input.username.trim();
    if (!/^[a-zA-Z0-9_.]+$/.test(cleanUsername)) {
      throw new UserError(
        "Seuls les chiffres, les lettres, les '_' et les '.' sont autorisés pour le pseudonyme",
      );
    }

    const existingUsername = await db.query.users.findFirst({
      where: eq(sql`LOWER(${schema.users.username})`, cleanUsername.toLowerCase()),
    });
    if (existingUsername) {
      throw new UserError('Ce pseudonyme est déjà pris');
    }

    this.validatePasswordComplexity(input.password);

    const passwordHash = await this.hashPassword(input.password);
    const discriminator = Math.floor(1000 + Math.random() * 9000).toString();

    // Create the account as UNVERIFIED (emailVerified: false)
    const [newUser] = await db
      .insert(schema.users)
      .values({
        username: input.username,
        discriminator,
        email: input.email.toLowerCase(),
        passwordHash,
        emailVerified: false,
        legalAcceptedVersion: LEGAL_VERSION,
        legalAcceptedAt: new Date(),
        // Where the account came from (member's invitation limit and tracking in the console)
        invitedById: !inviteInfo || inviteInfo.isMaster ? null : (inviteInfo.inviterId ?? null),
        invitedVia: !inviteInfo ? null : inviteInfo.isMaster ? 'MASTER' : (inviteInfo.type ?? null),
      })
      .returning();

    if (!newUser) {
      throw new UserError("Impossible de créer l'utilisateur");
    }

    if (newUser.invitedById) void this.alertIfInviteQuotaReached(newUser.invitedById);
    if (!inviteInfo?.isMaster) await InvitePolicyService.recordAccountCreated(ip);

    // Count one more use of the invitation (server or friend)
    if (inviteInfo?.type === 'FRIEND' && inviteInfo.inviteId) {
      await db
        .update(schema.friendInvites)
        .set({ uses: sql`${schema.friendInvites.uses} + 1` })
        .where(eq(schema.friendInvites.id, inviteInfo.inviteId));
    } else if (inviteInfo?.inviteId) {
      await db
        .update(schema.serverInvites)
        .set({ uses: sql`${schema.serverInvites.uses} + 1` })
        .where(eq(schema.serverInvites.id, inviteInfo.inviteId));
    }

    // Generate the secure email confirmation token
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const pollToken = crypto.randomBytes(32).toString('hex');
    const pollTokenHash = crypto.createHash('sha256').update(pollToken).digest('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 heures

    await db.insert(schema.emailVerificationTokens).values({
      userId: newUser.id,
      tokenHash,
      pollTokenHash,
      verified: false,
      inviteServerId: inviteInfo?.type === 'SERVER' ? inviteInfo.serverId : null,
      inviteUserId: inviteInfo?.type === 'FRIEND' ? inviteInfo.inviterId : null,
      expiresAt,
    });

    // Send the confirmation email in the background: the SMTP connection takes several seconds,
    // so the "Vérification requise" screen shows without waiting (a failure was already only logged)
    void MailService.sendVerificationEmail(newUser.email, newUser.username, rawToken).catch(
      (mailErr) => {
        console.error("❌ Erreur lors de l'envoi de l'email de vérification :", mailErr);
      },
    );

    return {
      message:
        'Compte initialisé avec succès. Veuillez vérifier votre adresse e-mail pour activer votre accès.',
      email: newUser.email,
      pollToken,
    };
  }

  /**
   * Checks an email confirmation token and activates the account
   */
  static async verifyEmail(
    token: string,
    device: SignInDevice,
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    if (!token) {
      throw new UserError('Jeton de validation manquant');
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const tokenRecord = await db.query.emailVerificationTokens.findFirst({
      where: eq(schema.emailVerificationTokens.tokenHash, tokenHash),
    });

    if (!tokenRecord) {
      throw new UserError('Jeton de confirmation invalide ou déjà utilisé');
    }

    if (tokenRecord.expiresAt < new Date()) {
      await db
        .delete(schema.emailVerificationTokens)
        .where(eq(schema.emailVerificationTokens.id, tokenRecord.id));
      throw new UserError(
        'Ce lien de confirmation a expiré (validité 24h). Veuillez demander un nouvel email.',
      );
    }

    // Activate the user's account
    await db
      .update(schema.users)
      .set({ emailVerified: true })
      .where(eq(schema.users.id, tokenRecord.userId));

    // If the invitation was tied to a server, add the user to it automatically
    if (tokenRecord.inviteServerId) {
      const existingMember = await db.query.serverMembers.findFirst({
        where: and(
          eq(schema.serverMembers.serverId, tokenRecord.inviteServerId),
          eq(schema.serverMembers.userId, tokenRecord.userId),
        ),
      });

      if (!existingMember) {
        await db.insert(schema.serverMembers).values({
          serverId: tokenRecord.inviteServerId,
          userId: tokenRecord.userId,
          role: 'MEMBER',
        });
      }
    }

    // If the invitation was tied to a friend, connect the two users automatically
    if (tokenRecord.inviteUserId) {
      const existing = await db.query.friendships.findFirst({
        where: or(
          and(
            eq(schema.friendships.requesterId, tokenRecord.userId),
            eq(schema.friendships.addresseeId, tokenRecord.inviteUserId),
          ),
          and(
            eq(schema.friendships.requesterId, tokenRecord.inviteUserId),
            eq(schema.friendships.addresseeId, tokenRecord.userId),
          ),
        ),
      });

      if (!existing) {
        await db.insert(schema.friendships).values({
          requesterId: tokenRecord.inviteUserId,
          addresseeId: tokenRecord.userId,
          status: 'ACCEPTED',
        });
      } else if (existing.status === 'PENDING') {
        await db
          .update(schema.friendships)
          .set({ status: 'ACCEPTED' })
          .where(eq(schema.friendships.id, existing.id));
      }

      const io = getIO();
      if (io) {
        io.to(`user:${tokenRecord.inviteUserId}`).emit('friend:update', {
          type: 'REQUEST_ACCEPTED',
        });
        io.to(`user:${tokenRecord.userId}`).emit('friend:update', { type: 'REQUEST_ACCEPTED' });
      }
    }

    // Mark the token as validated so other devices pick it up in real time
    await db
      .update(schema.emailVerificationTokens)
      .set({
        verified: true,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000), // valid 5 minutes for polling
      })
      .where(eq(schema.emailVerificationTokens.id, tokenRecord.id));

    // Load the verified user
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, tokenRecord.userId),
    });

    if (!user) {
      throw new UserError('Utilisateur introuvable');
    }

    const authUser = toAuthUser(user);

    // Sign the user in automatically with session tokens
    const { accessToken, refreshToken } = await this.issueTokens(authUser, device.label);
    await SessionService.rememberDevice(user.id, user.knownDevices, device.key);

    return { user: authUser, accessToken, refreshToken };
  }

  /**
   * Sends the confirmation email again for a pending account
   */
  static async resendVerification(
    email: string,
  ): Promise<{ success: boolean; message: string; pollToken?: string }> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.email, email.toLowerCase().trim()),
    });

    if (!user) {
      // Prevents address enumeration
      return {
        success: true,
        message:
          'Si un compte non vérifié existe avec cette adresse, un nouveau lien a été envoyé.',
      };
    }

    if (user.emailVerified) {
      throw new UserError(
        'Cette adresse e-mail est déjà confirmée. Vous pouvez vous connecter directement.',
      );
    }

    // Original invitation (friend or server link): carried over to the new link
    const previous = await db.query.emailVerificationTokens.findFirst({
      where: eq(schema.emailVerificationTokens.userId, user.id),
      orderBy: desc(schema.emailVerificationTokens.createdAt),
    });
    // Old links disabled (a hash nobody can reproduce), but tracking tokens are kept:
    // a "Vérification requise" screen open elsewhere (desktop app, another browser) still unlocks
    await db
      .update(schema.emailVerificationTokens)
      .set({ tokenHash: sql`md5(random()::text || ${schema.emailVerificationTokens.id}::text)` })
      .where(eq(schema.emailVerificationTokens.userId, user.id));

    // Generate a new token
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const pollToken = crypto.randomBytes(32).toString('hex');
    const pollTokenHash = crypto.createHash('sha256').update(pollToken).digest('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await db.insert(schema.emailVerificationTokens).values({
      userId: user.id,
      tokenHash,
      pollTokenHash,
      verified: false,
      inviteServerId: previous?.inviteServerId ?? null,
      inviteUserId: previous?.inviteUserId ?? null,
      expiresAt,
    });

    try {
      await MailService.sendVerificationEmail(user.email, user.username, rawToken);
    } catch (mailErr) {
      console.error("❌ Erreur lors de l'envoi de l'email de confirmation :", mailErr);
      throw new UserError(
        "Impossible d'expédier l'e-mail de confirmation. Veuillez réessayer dans un instant.",
        503,
        { cause: mailErr },
      );
    }

    return {
      success: true,
      message: 'Un nouvel e-mail de confirmation vous a été envoyé.',
      pollToken,
    };
  }

  /**
   * Polls email activation securely (lets the initial screen switch over
   * automatically even when the link was opened on a phone or in another tab).
   */
  static async pollVerification(
    email: string,
    pollToken: string,
    device: SignInDevice,
  ): Promise<{ verified: boolean; user?: AuthUser; accessToken?: string; refreshToken?: string }> {
    if (!email || !pollToken) {
      return { verified: false };
    }

    const user = await db.query.users.findFirst({
      where: eq(schema.users.email, email.toLowerCase().trim()),
    });

    if (!user) {
      return { verified: false };
    }

    const pollTokenHash = crypto.createHash('sha256').update(pollToken.trim()).digest('hex');

    const tokenRecord = await db.query.emailVerificationTokens.findFirst({
      where: and(
        eq(schema.emailVerificationTokens.userId, user.id),
        eq(schema.emailVerificationTokens.pollTokenHash, pollTokenHash),
      ),
    });

    if (!tokenRecord) {
      return { verified: false };
    }

    if (tokenRecord.expiresAt < new Date()) {
      await db
        .delete(schema.emailVerificationTokens)
        .where(eq(schema.emailVerificationTokens.id, tokenRecord.id));
      return { verified: false };
    }

    // The token is marked as validated OR the user is verified
    if (tokenRecord.verified || user.emailVerified) {
      // Delete the consumed token
      await db
        .delete(schema.emailVerificationTokens)
        .where(eq(schema.emailVerificationTokens.id, tokenRecord.id));

      const authUser = toAuthUser(user);
      const { accessToken, refreshToken } = await this.issueTokens(authUser, device.label);
      await SessionService.rememberDevice(user.id, user.knownDevices, device.key);

      return {
        verified: true,
        user: authUser,
        accessToken,
        refreshToken,
      };
    }

    return { verified: false };
  }

  /**
   * Authenticates a user with their credentials
   */
  static async login(
    input: LoginInput,
    ip: string | undefined,
    device: SignInDevice,
  ): Promise<
    | { twoFactorRequired: false; user: AuthUser; accessToken: string; refreshToken: string }
    | { twoFactorRequired: true; method: 'totp' | 'email'; challengeToken: string }
  > {
    const email = input.email.toLowerCase();
    // Too many failures on this account: CAPTCHA required before even checking the password
    if (CaptchaService.isEnabled() && loginFailures.isBlocked(email)) {
      try {
        await CaptchaService.assertValid(input.captchaToken, ip);
      } catch (err) {
        throw Object.assign(
          new UserError(
            input.captchaToken
              ? publicMessage(err, 'Vérification anti-robot impossible. Réessayez.')
              : 'Trop de tentatives : vérification anti-robot requise.',
          ),
          {
            code: 'CAPTCHA_REQUIRED',
          },
        );
      }
    }

    const user = await db.query.users.findFirst({
      where: eq(schema.users.email, email),
    });

    this.dummyHash ??= this.hashPassword(crypto.randomBytes(16).toString('hex'));
    const isValid = await this.verifyPassword(
      user?.passwordHash ?? (await this.dummyHash),
      input.password,
    );
    if (!user || !isValid) {
      if (loginFailures.fail(email)) {
        void SecurityAlertService.notify(
          'login-lockout',
          `5 mauvais mots de passe en 15 min sur ${user ? `le compte ${user.username}#${user.discriminator}${user.isAdmin ? ' (ADMIN)' : ''}` : `une adresse sans compte (${email})`}, dernière IP ${ip ?? 'inconnue'} : CAPTCHA désormais exigé. Pas d'autre alerte de ce type pendant 1 h, même si d'autres comptes sont visés.`,
        );
      }
      throw new UserError('Identifiants invalides');
    }
    loginFailures.reset(email);

    const suspension = getActiveSuspension(user);
    if (suspension) {
      throw new UserError(formatSuspensionMessage(suspension));
    }

    // Strict check that the email has been confirmed
    if (!user.emailVerified) {
      throw new UserError(
        "Votre adresse e-mail n'a pas encore été confirmée. Veuillez vérifier votre boîte de réception ou vos spams.",
      );
    }

    // Two-factor authentication: no session before the authenticator code (5-minute challenge)
    if (user.twoFactorEnabledAt) {
      const { TwoFactorService } = await import('./two-factor.service.js');
      return {
        twoFactorRequired: true,
        method: 'totp',
        challengeToken: TwoFactorService.createLoginChallenge(user.id),
      };
    }

    // Device never used by this account: a code sent by e-mail proves it is the owner.
    // Local seed/demo accounts (*.test) skip it outside production, for the test scripts.
    const isLocalTestAccount = env.NODE_ENV !== 'production' && email.endsWith('.test');
    if (!user.knownDevices.includes(device.key) && !isLocalTestAccount) {
      const { TwoFactorService } = await import('./two-factor.service.js');
      return {
        twoFactorRequired: true,
        method: 'email',
        challengeToken: await TwoFactorService.startEmailChallenge(user, device),
      };
    }

    return {
      twoFactorRequired: false,
      ...(await this.createSession(user, ip, 'mot de passe', device)),
    };
  }

  /** Opens a session: access token + persisted refresh token (after the password, and the 2FA code if needed). */
  static async createSession(
    user: typeof schema.users.$inferSelect,
    ip: string | undefined,
    via: string,
    device: SignInDevice,
    options: { alertNewDevice?: boolean } = {},
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    const suspension = getActiveSuspension(user);
    if (suspension) {
      throw new UserError(formatSuspensionMessage(suspension));
    }

    const authUser = toAuthUser(user);
    const { accessToken, refreshToken } = await this.issueTokens(authUser, device.label);

    if (user.isAdmin && ip) void SecurityAlertService.adminLogin(user, ip, via);

    const isNewDevice = await SessionService.rememberDevice(user.id, user.knownDevices, device.key);
    if (isNewDevice && options.alertNewDevice !== false) {
      void MailService.sendSecurityNotice(user.email, user.username, 'NOUVELLE CONNEXION', [
        `Votre compte KZZT vient d’être ouvert sur un appareil jamais utilisé jusqu’ici : ${device.label}.`,
        'Si c’est vous, rien à faire. Sinon, déconnectez cet appareil dans Paramètres › Compte & Sécurité › Appareils connectés, puis changez votre mot de passe.',
      ]).catch(() => {});
    }

    return { user: authUser, accessToken, refreshToken };
  }

  /**
   * Refreshes the session tokens (refresh token rotation)
   */
  static async refresh(
    rawRefreshToken: string,
  ): Promise<{ accessToken: string; refreshToken: string; user: AuthUser }> {
    let payload: { sub: string };
    try {
      payload = jwt.verify(rawRefreshToken, env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] }) as {
        sub: string;
      };
    } catch {
      throw new UserError('Session expirée');
    }

    const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');

    // Check that the token exists in the database
    const storedToken = await db.query.refreshTokens.findFirst({
      where: eq(schema.refreshTokens.tokenHash, tokenHash),
    });

    if (!storedToken || storedToken.expiresAt < new Date()) {
      if (storedToken) {
        await db.delete(schema.refreshTokens).where(eq(schema.refreshTokens.id, storedToken.id));
      }
      throw new UserError('Session invalide ou expirée');
    }

    // 60-second grace period: instead of deleting it immediately,
    // leave a safety window so that concurrent requests or tabs waking up
    // do not destroy the session.
    // The grace period can only get shorter: an already reused token never has its deadline pushed back
    // (otherwise a stolen token, replayed every 59 s, would stay valid forever).
    const graceEnd = new Date(Date.now() + 60 * 1000);
    if (storedToken.expiresAt > graceEnd) {
      await db
        .update(schema.refreshTokens)
        .set({ expiresAt: graceEnd })
        .where(eq(schema.refreshTokens.id, storedToken.id));
    }

    // Asynchronous cleanup of truly expired tokens
    db.delete(schema.refreshTokens)
      .where(sql`${schema.refreshTokens.expiresAt} < NOW()`)
      .catch(() => {});

    // Load the user
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, payload.sub),
    });

    if (!user || user.deletedAt || getActiveSuspension(user)) {
      throw new UserError('Session invalide ou expirée');
    }

    const authUser = toAuthUser(user);

    // Same session (same device): only the token pair changes
    const { accessToken, refreshToken } = await this.issueTokens(authUser, storedToken.device, {
      id: storedToken.sessionId,
      signedInAt: storedToken.signedInAt,
    });

    return { accessToken, refreshToken, user: authUser };
  }

  /**
   * Updates the user profile (username, avatar)
   */
  static async updateProfile(
    userId: string,
    input: { username?: string; avatarUrl?: string | null },
  ): Promise<AuthUser> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      throw new UserError('Utilisateur introuvable');
    }

    const updates: any = { updatedAt: new Date() };

    if (input.username !== undefined && input.username.trim()) {
      const cleanUsername = input.username.trim();
      if (!/^[a-zA-Z0-9_.]+$/.test(cleanUsername)) {
        throw new UserError(
          "Seuls les chiffres, les lettres, les '_' et les '.' sont autorisés pour le pseudonyme",
        );
      }
      if (cleanUsername.length < 3) {
        throw new UserError('Le pseudonyme doit comporter au moins 3 caractères');
      }
      if (cleanUsername.length > 32) {
        throw new UserError('Le pseudonyme ne peut pas dépasser 32 caractères');
      }
      if (cleanUsername.toLowerCase() !== user.username.toLowerCase()) {
        const existing = await db.query.users.findFirst({
          where: and(
            eq(sql`LOWER(${schema.users.username})`, cleanUsername.toLowerCase()),
            ne(schema.users.id, userId),
          ),
        });
        if (existing) {
          throw new UserError('Ce pseudonyme est déjà pris');
        }
      }
      updates.username = cleanUsername;
    }

    if (input.avatarUrl !== undefined) {
      // New avatar: a file uploaded to KZZT, never an external URL (which would track viewers)
      if (
        input.avatarUrl &&
        input.avatarUrl !== user.avatarUrl &&
        !isOwnUploadUrl(input.avatarUrl)
      ) {
        throw new UserError('Avatar invalide : importez une image.');
      }
      updates.avatarUrl = input.avatarUrl;
    }

    const [updated] = await db
      .update(schema.users)
      .set(updates)
      .where(eq(schema.users.id, userId))
      .returning();

    if (!updated) {
      throw new UserError('Échec de la mise à jour du profil');
    }

    return toAuthUser(updated);
  }

  /**
   * Why an account can no longer be used (to explain it on the realtime connection).
   */
  static async getUnavailableAccountError(
    userId: string,
  ): Promise<{ code: string; message: string }> {
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
    const suspension = user && !user.deletedAt ? getActiveSuspension(user) : null;
    if (suspension)
      return { code: 'ACCOUNT_SUSPENDED', message: formatSuspensionMessage(suspension) };
    return { code: 'ACCOUNT_DELETED', message: 'Ce compte utilisateur n’existe plus.' };
  }

  /**
   * Fetches a user by id
   */
  static async getUserById(userId: string): Promise<AuthUser | null> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });
    // A deleted or suspended account can no longer authenticate (API and realtime)
    if (!user || user.deletedAt || getActiveSuspension(user)) return null;
    return toAuthUser(user);
  }

  /**
   * Records acceptance of the current terms and privacy policy
   * (accounts created before they were published, or after a new version).
   */
  static async acceptLegal(userId: string, version: string): Promise<AuthUser> {
    assertCurrentLegalVersion(version);
    const [user] = await db
      .update(schema.users)
      .set({
        legalAcceptedVersion: LEGAL_VERSION,
        legalAcceptedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(schema.users.id, userId), sql`${schema.users.deletedAt} IS NULL`))
      .returning();
    if (!user) throw new UserError('Compte utilisateur introuvable ou supprimé');
    return toAuthUser(user);
  }

  /**
   * Revokes a refresh token (sign-out)
   */
  static async revokeRefreshToken(rawRefreshToken: string): Promise<void> {
    const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
    await db.delete(schema.refreshTokens).where(eq(schema.refreshTokens.tokenHash, tokenHash));
  }

  /**
   * Password reset request (sends a secure token by email)
   */
  static async requestPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
    const cleanEmail = email.toLowerCase().trim();
    const user = await db.query.users.findFirst({
      where: eq(schema.users.email, cleanEmail),
    });

    if (!user) {
      // Prevents address enumeration
      return {
        success: true,
        message:
          'Si un compte existe avec cette adresse, un lien de réinitialisation a été envoyé.',
      };
    }

    // Delete this user's old reset tokens
    await db
      .delete(schema.passwordResetTokens)
      .where(eq(schema.passwordResetTokens.userId, user.id));

    // Generate a random 32-byte cryptographic token (64 hex characters)
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 heure

    await db.insert(schema.passwordResetTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    try {
      await MailService.sendPasswordResetEmail(user.email, user.username, rawToken);
    } catch (mailErr) {
      console.error("❌ Erreur lors de l'envoi de l'email de réinitialisation :", mailErr);
    }

    return {
      success: true,
      message: 'Si un compte existe avec cette adresse, un lien de réinitialisation a été envoyé.',
    };
  }

  /**
   * Validates the token and applies the new password
   */
  static async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<{ success: boolean; message: string }> {
    if (!token || !token.trim()) {
      throw new UserError('Jeton de réinitialisation manquant');
    }

    if (!newPassword || newPassword.length < 8) {
      throw new UserError('Le nouveau mot de passe doit comporter au moins 8 caractères');
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const resetRecord = await db.query.passwordResetTokens.findFirst({
      where: eq(schema.passwordResetTokens.tokenHash, tokenHash),
    });

    if (!resetRecord) {
      throw new UserError('Ce lien de réinitialisation est invalide ou a déjà été utilisé.');
    }

    if (resetRecord.expiresAt < new Date()) {
      await db
        .delete(schema.passwordResetTokens)
        .where(eq(schema.passwordResetTokens.id, resetRecord.id));
      throw new UserError(
        'Ce lien de réinitialisation a expiré (validité 1 heure). Veuillez renouveler votre demande.',
      );
    }

    // Check the password strength rules
    this.validatePasswordComplexity(newPassword);

    // Hash the new password with Argon2id
    const newPasswordHash = await this.hashPassword(newPassword);

    // Update the user and make sure their email is marked as verified
    await db
      .update(schema.users)
      .set({
        passwordHash: newPasswordHash,
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, resetRecord.userId));

    // Consume the token
    await db
      .delete(schema.passwordResetTokens)
      .where(eq(schema.passwordResetTokens.id, resetRecord.id));

    // Revoke every existing session to force a clean sign-in
    await SessionService.revoke(resetRecord.userId);

    const owner = await db.query.users.findFirst({
      where: eq(schema.users.id, resetRecord.userId),
    });
    if (owner)
      this.notifyPasswordChanged(
        owner,
        'via le lien « mot de passe oublié » reçu par e-mail. Toutes vos sessions ont été fermées.',
      );

    return {
      success: true,
      message:
        'Votre mot de passe a été mis à jour avec succès. Vous pouvez maintenant vous connecter.',
    };
  }

  /**
   * Checks the minimum password complexity
   */
  static validatePasswordComplexity(password: string): void {
    if (!password || password.length < 8) {
      throw new UserError('Le mot de passe doit comporter au moins 8 caractères.');
    }
    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[^a-zA-Z0-9]/.test(password);

    if (!hasLower || !hasUpper || !hasNumber || !hasSpecial) {
      throw new UserError(
        'Le mot de passe doit contenir au minimum une minuscule, une majuscule, un chiffre et un caractère spécial.',
      );
    }
  }

  /**
   * Changes the password of a signed-in user
   */
  static async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentRefreshToken?: string,
  ): Promise<{ success: boolean; message: string }> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      throw new UserError('Utilisateur introuvable.');
    }

    const isCurrentValid = await this.verifyPassword(user.passwordHash, currentPassword);
    if (!isCurrentValid) {
      throw new UserError("L'ancien mot de passe est incorrect.");
    }

    this.validatePasswordComplexity(newPassword);

    const newPasswordHash = await this.hashPassword(newPassword);

    await db
      .update(schema.users)
      .set({
        passwordHash: newPasswordHash,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, userId));

    // Sign out every other device (the current session is kept)
    await SessionService.revoke(userId, {
      keep: await SessionService.sessionIdOfRefreshToken(currentRefreshToken),
    });

    this.notifyPasswordChanged(
      user,
      'depuis les paramètres de votre compte. Vos autres appareils ont été déconnectés.',
    );

    return {
      success: true,
      message: 'Votre mot de passe a été modifié avec succès.',
    };
  }

  /** A member just brought in their maximum number of accounts for the week: worth checking (accomplice, stolen account, bots). */
  private static async alertIfInviteQuotaReached(inviterId: string): Promise<void> {
    try {
      const quota = await InvitePolicyService.getQuota(inviterId);
      if (quota.unlimited || quota.used < quota.limit) return;
      const inviter = await db.query.users.findFirst({
        where: eq(schema.users.id, inviterId),
        columns: { username: true, discriminator: true },
      });
      await SecurityAlertService.notify(
        `invite-quota:${inviterId}`,
        `${inviter?.username ?? '?'}#${inviter?.discriminator ?? '?'} a fait entrer ${quota.used} comptes en ${quota.windowDays} jours (limite atteinte) : vérifie ces inscriptions dans la console admin.`,
      );
    } catch (err) {
      console.error('❌ Contrôle du quota d’invitations impossible :', (err as Error).message);
    }
  }

  /** Warns the account holder: if it was not them, they see it right away. */
  private static notifyPasswordChanged(
    user: { email: string; username: string },
    how: string,
  ): void {
    void MailService.sendSecurityNotice(user.email, user.username, 'MOT DE PASSE MODIFIÉ', [
      `Le mot de passe de votre compte KZZT vient d’être changé ${how}`,
      'Si ce n’est pas vous, utilisez tout de suite « Mot de passe oublié » sur l’écran de connexion pour reprendre la main, puis activez la double authentification.',
    ]).catch(() => {});
  }

  /**
   * Checks in real time whether a username is valid and available
   */
  static async checkUsernameAvailability(
    username: string,
    excludeUserId?: string,
  ): Promise<{ available: boolean; message: string; reason?: string }> {
    const clean = (username || '').trim();
    if (!clean) {
      return {
        available: false,
        message: 'Veuillez saisir un pseudonyme.',
        reason: 'EMPTY',
      };
    }
    if (clean.length < 3) {
      return {
        available: false,
        message: 'Le pseudonyme doit comporter au moins 3 caractères.',
        reason: 'TOO_SHORT',
      };
    }
    if (clean.length > 32) {
      return {
        available: false,
        message: 'Le pseudonyme ne peut pas dépasser 32 caractères.',
        reason: 'TOO_LONG',
      };
    }
    if (!/^[a-zA-Z0-9_.]+$/.test(clean)) {
      return {
        available: false,
        message: "Seuls les chiffres, les lettres, les '_' et les '.' sont autorisés.",
        reason: 'INVALID_CHARS',
      };
    }

    const conditions = [eq(sql`LOWER(${schema.users.username})`, clean.toLowerCase())];
    if (excludeUserId) {
      conditions.push(ne(schema.users.id, excludeUserId));
    }

    const existing = await db.query.users.findFirst({
      where: and(...conditions),
    });

    if (existing) {
      return {
        available: false,
        message: 'Ce pseudonyme est déjà pris.',
        reason: 'TAKEN',
      };
    }

    return {
      available: true,
      message: 'Ce pseudonyme est disponible.',
    };
  }
}
