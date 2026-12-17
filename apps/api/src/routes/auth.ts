import crypto from 'crypto';
import { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  RegisterInputSchema,
  AcceptLegalSchema,
  LoginInputSchema,
  UpdateProfileSchema,
  VerifyEmailSchema,
  ResendVerificationSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
  ChangePasswordSchema,
  VerifyEmailChangeCodeSchema,
  ConfirmEmailChangeSchema,
  SetStealthKeySchema,
  RevealStealthKeySchema,
} from '@kzzt/shared';
import { AuthService, type SignInDevice } from '../services/auth.service.js';
import { EmailChangeService } from '../services/email-change.service.js';
import { StealthKeyService } from '../services/stealth-key.service.js';
import { env } from '../config/env.js';
import { getIO, updateVoiceParticipantProfile, emitToContacts } from '../socket/index.js';
import { CaptchaService } from '../services/captcha.service.js';
import { InvitePolicyService } from '../services/invite-policy.service.js';
import { TwoFactorService } from '../services/two-factor.service.js';
import { getClientIp } from '../config/clientIp.js';
import { QrLoginService, describeDevice } from '../services/qr-login.service.js';
import { UserError, replyError } from '../config/publicError.js';

const DEVICE_COOKIE_NAME = 'dk_device';
const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Device signing in: its label (« Mac · Chrome », the desktop app says so with X-KZZT-Client) and
 * the hash of a random id kept in a long-lived cookie, which tells two devices of the same kind apart.
 */
function requestDevice(request: FastifyRequest, reply: FastifyReply): SignInDevice {
  const existing = request.cookies[DEVICE_COOKIE_NAME];
  const id =
    existing && DEVICE_ID_PATTERN.test(existing)
      ? existing
      : crypto.randomBytes(32).toString('base64url');
  // Renewed on each sign-in: a device in use is never forgotten
  reply.setCookie(DEVICE_COOKIE_NAME, id, {
    path: '/',
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 400 * 24 * 60 * 60,
  });
  return {
    label: describeDevice(
      request.headers['user-agent'],
      request.headers['x-kzzt-client'] === 'desktop' ? 'desktop' : 'browser',
    ),
    key: crypto.createHash('sha256').update(id).digest('hex'),
  };
}

const REFRESH_COOKIE_NAME = 'dk_refresh_token';

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Public CAPTCHA configuration (Turnstile site key, or null if disabled)
  app.get('/captcha-config', async (_request, reply) => {
    return reply
      .header('Cache-Control', 'no-store')
      .send({ siteKey: CaptchaService.getPublicSiteKey() });
  });

  // Public registration mode (the sign-in screen offers "Créer un compte" when it is open to everyone)
  app.get('/registration-config', async (_request, reply) => {
    return reply
      .header('Cache-Control', 'no-store')
      .send({ mode: await InvitePolicyService.getMode() });
  });

  // Sign-up (invitation depending on the registration mode, then confirmation email)
  app.post(
    '/register',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },
      schema: {
        body: RegisterInputSchema,
      },
    },
    async (request, reply) => {
      try {
        await CaptchaService.assertValid(request.body.captchaToken, getClientIp(request));
        const result = await AuthService.register(request.body, getClientIp(request));
        return reply.status(201).send(result);
      } catch (err) {
        return replyError(reply, err, 400, "Erreur lors de l'inscription");
      }
    },
  );

  // Email address confirmation through a secure token
  app.post(
    '/verify-email',
    {
      config: {
        rateLimit: {
          max: 15,
          timeWindow: '1 minute',
        },
      },
      schema: {
        body: VerifyEmailSchema,
      },
    },
    async (request, reply) => {
      try {
        const { user, accessToken, refreshToken } = await AuthService.verifyEmail(
          request.body.token,
          requestDevice(request, reply),
        );

        reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, {
          path: '/',
          httpOnly: true,
          secure: env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: 30 * 24 * 60 * 60,
        });

        return reply.status(200).send({
          user,
          accessToken,
          message: 'Adresse e-mail vérifiée avec succès ! Connexion établie.',
        });
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de vérifier ce jeton.');
      }
    },
  );

  // Send the confirmation email again
  app.post(
    '/resend-verification',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '5 minutes',
        },
      },
      schema: {
        body: ResendVerificationSchema,
      },
    },
    async (request, reply) => {
      try {
        const result = await AuthService.resendVerification(request.body.email);
        return reply.status(200).send(result);
      } catch (err) {
        return replyError(reply, err, 400, "Impossible de renvoyer l'email.");
      }
    },
  );

  // Email validation status polling
  app.post(
    '/poll-verification',
    {
      config: {
        rateLimit: {
          max: 60,
          timeWindow: '1 minute',
        },
      },
      schema: {
        body: z.object({
          email: z.string().email(),
          pollToken: z.string().min(10),
        }),
      },
    },
    async (request, reply) => {
      try {
        const result = await AuthService.pollVerification(
          request.body.email,
          request.body.pollToken,
          requestDevice(request, reply),
        );

        if (result.verified && result.refreshToken) {
          reply.setCookie(REFRESH_COOKIE_NAME, result.refreshToken, {
            path: '/',
            httpOnly: true,
            secure: env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60,
          });
        }

        return reply.status(200).send({
          verified: result.verified,
          user: result.user,
          accessToken: result.accessToken,
        });
      } catch {
        return reply.status(200).send({ verified: false });
      }
    },
  );

  // Public validation & preview of an invitation (no authentication)
  app.get(
    '/invite/:code',
    {
      schema: {
        params: z.object({
          code: z.string().min(1),
        }),
      },
    },
    async (request, reply) => {
      try {
        const inviteInfo = await AuthService.validateInvite(request.params.code);
        return reply.send(inviteInfo);
      } catch (err) {
        return replyError(reply, err, 404, 'Invitation introuvable ou expirée');
      }
    },
  );

  // Realtime check that a username is available and valid
  app.get(
    '/check-username',
    {
      schema: {
        querystring: z.object({
          username: z.string().default(''),
          excludeUserId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const result = await AuthService.checkUsernameAvailability(
        request.query.username,
        request.query.excludeUserId,
      );
      return reply.send(result);
    },
  );

  // Password reset request (forgotten password)
  app.post(
    '/forgot-password',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '5 minutes',
        },
      },
      schema: {
        body: ForgotPasswordSchema,
      },
    },
    async (request, reply) => {
      try {
        await CaptchaService.assertValid(request.body.captchaToken, getClientIp(request));
        const result = await AuthService.requestPasswordReset(request.body.email);
        return reply.status(200).send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de traiter la demande.');
      }
    },
  );

  // Validate the new password
  app.post(
    '/reset-password',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '5 minutes',
        },
      },
      schema: {
        body: ResetPasswordSchema,
      },
    },
    async (request, reply) => {
      try {
        const result = await AuthService.resetPassword(
          request.body.token,
          request.body.newPassword,
        );
        return reply.status(200).send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de réinitialiser le mot de passe.');
      }
    },
  );

  // Sign-in (limited to 15 attempts / minute against brute force)
  app.post(
    '/login',
    {
      config: {
        rateLimit: {
          max: 15,
          timeWindow: '1 minute',
        },
      },
      schema: {
        body: LoginInputSchema,
      },
    },
    async (request, reply) => {
      try {
        const result = await AuthService.login(
          request.body,
          getClientIp(request),
          requestDevice(request, reply),
        );
        if (result.twoFactorRequired) {
          // Correct password: the session only opens with a code (POST /2fa/login), from the
          // authenticator app or, for an unknown device, sent by e-mail
          return reply.send({
            twoFactorRequired: true,
            method: result.method,
            challengeToken: result.challengeToken,
          });
        }
        const { user, accessToken, refreshToken } = result;

        reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, {
          path: '/',
          httpOnly: true,
          secure: env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: 30 * 24 * 60 * 60,
        });

        return reply.send({
          user,
          accessToken,
        });
      } catch (err) {
        if (err instanceof UserError && (err as { code?: string }).code === 'CAPTCHA_REQUIRED') {
          return reply.status(401).send({ error: err.message, code: 'CAPTCHA_REQUIRED' });
        }
        return replyError(reply, err, 401, 'Connexion impossible pour le moment. Réessayez.');
      }
    },
  );

  // Sign-in, second step: authenticator code or backup code
  app.post(
    '/2fa/login',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        body: z.object({
          challengeToken: z.string().min(20).max(2048),
          code: z.string().min(6).max(12),
        }),
      },
    },
    async (request, reply) => {
      try {
        const { user, accessToken, refreshToken, usedBackupCode } =
          await TwoFactorService.completeLogin(
            request.body.challengeToken,
            request.body.code,
            getClientIp(request),
            requestDevice(request, reply),
          );
        reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, {
          path: '/',
          httpOnly: true,
          secure: env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: 30 * 24 * 60 * 60,
        });
        return reply.send({ user, accessToken, usedBackupCode });
      } catch (err) {
        return replyError(reply, err, 401, 'Code incorrect.');
      }
    },
  );

  // Two-factor authentication management by the signed-in user
  app.get('/2fa/status', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    try {
      return reply.send(await TwoFactorService.getStatus(request.user.sub));
    } catch (err) {
      return replyError(reply, err, 400);
    }
  });

  app.post(
    '/2fa/setup',
    {
      preHandler: [fastify.authenticate],
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
      schema: { body: z.object({ currentPassword: z.string().min(1) }) },
    },
    async (request, reply) => {
      try {
        return reply
          .header('Cache-Control', 'no-store')
          .send(await TwoFactorService.startSetup(request.user.sub, request.body.currentPassword));
      } catch (err) {
        return replyError(reply, err, 400, "Impossible de démarrer l'activation.");
      }
    },
  );

  app.post(
    '/2fa/enable',
    {
      preHandler: [fastify.authenticate],
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
      schema: { body: z.object({ code: z.string().min(6).max(7) }) },
    },
    async (request, reply) => {
      try {
        return reply
          .header('Cache-Control', 'no-store')
          .send(
            await TwoFactorService.confirmSetup(
              request.user.sub,
              request.body.code,
              request.cookies[REFRESH_COOKIE_NAME],
            ),
          );
      } catch (err) {
        return replyError(reply, err, 400, "Impossible d'activer la double authentification.");
      }
    },
  );

  app.post(
    '/2fa/disable',
    {
      preHandler: [fastify.authenticate],
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
      schema: {
        body: z.object({ currentPassword: z.string().min(1), code: z.string().min(6).max(12) }),
      },
    },
    async (request, reply) => {
      try {
        return reply.send(
          await TwoFactorService.disable(
            request.user.sub,
            request.body.currentPassword,
            request.body.code,
            request.cookies[REFRESH_COOKIE_NAME],
          ),
        );
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de désactiver la double authentification.');
      }
    },
  );

  app.post(
    '/2fa/backup-codes',
    {
      preHandler: [fastify.authenticate],
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
      schema: { body: z.object({ code: z.string().min(6).max(7) }) },
    },
    async (request, reply) => {
      try {
        return reply
          .header('Cache-Control', 'no-store')
          .send(await TwoFactorService.regenerateBackupCodes(request.user.sub, request.body.code));
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de régénérer les codes de secours.');
      }
    },
  );

  // Session refresh (token refresh)
  app.post('/refresh', async (request, reply) => {
    const rawRefreshToken = request.cookies[REFRESH_COOKIE_NAME];
    if (!rawRefreshToken) {
      return reply.status(401).send({ error: 'Aucun jeton de rafraîchissement trouvé' });
    }

    try {
      const { user, accessToken, refreshToken } = await AuthService.refresh(rawRefreshToken);

      reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, {
        path: '/',
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 30 * 24 * 60 * 60,
      });

      return reply.send({
        user,
        accessToken,
      });
    } catch (err) {
      // Only an invalid session signs the user out; an outage must not
      if (err instanceof UserError) reply.clearCookie(REFRESH_COOKIE_NAME, { path: '/' });
      return replyError(reply, err, 401);
    }
  });

  // QR code sign-in (the computer shows the code, a signed-in phone approves it)
  const qrCodeSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Code QR invalide.');

  app.post(
    '/qr/start',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: { body: z.object({ client: z.enum(['desktop', 'browser']).default('browser') }) },
    },
    async (request) =>
      QrLoginService.start({
        userAgent: request.headers['user-agent'],
        client: request.body.client,
        ip: getClientIp(request),
        origin: typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
      }),
  );

  app.post(
    '/qr/poll',
    {
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
      schema: { body: z.object({ pollToken: z.string().min(20).max(64) }) },
    },
    async (request, reply) => {
      const result = await QrLoginService.poll(
        request.body.pollToken,
        requestDevice(request, reply).key,
      );
      if (result.status !== 'approved') return { status: result.status };
      reply.setCookie(REFRESH_COOKIE_NAME, result.refreshToken, {
        path: '/',
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 30 * 24 * 60 * 60,
      });
      return { status: result.status, user: result.user, accessToken: result.accessToken };
    },
  );

  // Link opened on a phone that is not signed in yet (no information returned)
  app.post(
    '/qr/hold',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { body: z.object({ code: qrCodeSchema }) },
    },
    async (request, reply) => {
      try {
        await QrLoginService.hold(request.body.code);
        return { ok: true };
      } catch (err) {
        return replyError(reply, err, 410);
      }
    },
  );

  app.post(
    '/qr/scan',
    {
      preHandler: [fastify.authenticate],
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { body: z.object({ code: qrCodeSchema }) },
    },
    async (request, reply) => {
      try {
        return await QrLoginService.scan(request.body.code);
      } catch (err) {
        return replyError(reply, err, 410);
      }
    },
  );

  app.post(
    '/qr/decide',
    {
      preHandler: [fastify.authenticate],
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { body: z.object({ code: qrCodeSchema, approve: z.boolean() }) },
    },
    async (request, reply) => {
      try {
        await QrLoginService.decide(request.body.code, request.user.sub, request.body.approve);
        return { ok: true };
      } catch (err) {
        return replyError(reply, err, 410);
      }
    },
  );

  // Sign-out
  app.post('/logout', async (request, reply) => {
    const rawRefreshToken = request.cookies[REFRESH_COOKIE_NAME];
    if (rawRefreshToken) {
      await AuthService.revokeRefreshToken(rawRefreshToken).catch(() => {});
    }

    reply.clearCookie(REFRESH_COOKIE_NAME, { path: '/' });
    return reply.send({ success: true, message: 'Déconnecté avec succès' });
  });

  // User profile (protected route)
  app.get(
    '/me',
    {
      preHandler: [fastify.authenticate],
    },
    async (request, reply) => {
      const authUser = await AuthService.getUserById(request.user.sub);

      if (!authUser) {
        reply.clearCookie(REFRESH_COOKIE_NAME, { path: '/' });
        return reply.status(401).send({ error: 'Compte utilisateur introuvable ou supprimé' });
      }

      return reply.send({
        user: authUser,
      });
    },
  );

  // Acceptance of the current terms and privacy policy
  app.post(
    '/legal/accept',
    {
      preHandler: [fastify.authenticate],
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { body: AcceptLegalSchema },
    },
    async (request, reply) => {
      try {
        const user = await AuthService.acceptLegal(request.user.sub, request.body.version);
        return reply.send({ user });
      } catch (err) {
        return replyError(reply, err, 400, "Impossible d'enregistrer votre acceptation");
      }
    },
  );

  // User profile update (username, avatar)
  app.patch(
    '/profile',
    {
      preHandler: [fastify.authenticate],
      schema: {
        body: UpdateProfileSchema,
      },
    },
    async (request, reply) => {
      try {
        const user = await AuthService.updateProfile(request.user.sub, request.body as any);
        updateVoiceParticipantProfile(user.id, user.username, user.avatarUrl ?? null);
        const io = getIO();
        if (io) {
          await emitToContacts(user.id, 'user:updated', {
            id: user.id,
            username: user.username,
            discriminator: user.discriminator,
            avatarUrl: user.avatarUrl,
          });
        }
        return reply.send({ user });
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de mettre à jour le profil');
      }
    },
  );

  // Password change (signed-in user)
  app.post(
    '/change-password',
    {
      preHandler: [fastify.authenticate],
      schema: {
        body: ChangePasswordSchema,
      },
    },
    async (request, reply) => {
      try {
        const result = await AuthService.changePassword(
          request.user.sub,
          request.body.currentPassword,
          request.body.newPassword,
          request.cookies[REFRESH_COOKIE_NAME],
        );
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de modifier le mot de passe');
      }
    },
  );

  // Request a 6-character verification code to change the email address
  app.post(
    '/email-change/request-code',
    {
      preHandler: [fastify.authenticate],
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
    },
    async (request, reply) => {
      try {
        const result = await EmailChangeService.requestEmailChangeCode(request.user.sub);
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, "Impossible d'envoyer le code de vérification.");
      }
    },
  );

  // Check the 6-character code to allow the change
  app.post(
    '/email-change/verify-code',
    {
      preHandler: [fastify.authenticate],
      schema: {
        body: VerifyEmailChangeCodeSchema,
      },
    },
    async (request, reply) => {
      try {
        const body = request.body as any;
        const result = await EmailChangeService.verifyEmailChangeCode(request.user.sub, body.code);
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Code de vérification invalide.');
      }
    },
  );

  // Enter the new address (password required): a code is sent to that address
  app.post(
    '/email-change/request-new-code',
    {
      preHandler: [fastify.authenticate],
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
      schema: {
        body: ConfirmEmailChangeSchema,
      },
    },
    async (request, reply) => {
      try {
        const body = request.body as any;
        const result = await EmailChangeService.requestNewEmailCode(
          request.user.sub,
          body.verificationToken,
          body.newEmail,
          body.currentPassword,
        );
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, "Impossible d'envoyer le code à cette adresse e-mail.");
      }
    },
  );

  // Check the code received at the new address: the change is then applied
  app.post(
    '/email-change/verify-new-code',
    {
      preHandler: [fastify.authenticate],
      schema: {
        body: VerifyEmailChangeCodeSchema,
      },
    },
    async (request, reply) => {
      try {
        const body = request.body as any;
        const result = await EmailChangeService.verifyNewEmailCode(request.user.sub, body.code);
        const io = getIO();
        if (io && result.user) {
          await emitToContacts(result.user.id, 'user:updated', {
            id: result.user.id,
            username: result.user.username,
            discriminator: result.user.discriminator,
            avatarUrl: result.user.avatarUrl,
          });
        }
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, "Impossible de modifier l'adresse e-mail.");
      }
    },
  );

  // Stealth scrambling protocol: reveal the key in plain text (requires the account password)
  app.post(
    '/stealth-key/reveal',
    {
      preHandler: [fastify.authenticate],
      schema: {
        body: RevealStealthKeySchema,
      },
    },
    async (request, reply) => {
      try {
        const body = request.body as any;
        const result = await StealthKeyService.revealStealthKey(
          request.user.sub,
          body.currentPassword,
        );
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de révéler la clé furtive.');
      }
    },
  );

  // Stealth scrambling protocol: set or remove the key (requires the account password)
  app.post(
    '/stealth-key',
    {
      preHandler: [fastify.authenticate],
      schema: {
        body: SetStealthKeySchema,
      },
    },
    async (request, reply) => {
      try {
        const body = request.body as any;
        const result = await StealthKeyService.setStealthKey(
          request.user.sub,
          body.currentPassword,
          body.stealthKey,
        );
        return reply.send(result);
      } catch (err) {
        return replyError(reply, err, 400, 'Impossible de configurer la clé furtive.');
      }
    },
  );
};
