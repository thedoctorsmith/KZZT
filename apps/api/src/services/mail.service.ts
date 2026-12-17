import nodemailer, { type SendMailOptions, type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import { currentLocale, translate } from '../i18n/index.js';
import { localizeMail } from '../i18n/mail.js';

/** Escapes a value inserted into an email's HTML. */
const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export class MailService {
  private static transporter: Transporter | null = null;

  private static getTransporter(): Transporter | null {
    if (!env.SMTP_HOST) {
      return null;
    }

    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth:
          env.SMTP_USER && env.SMTP_PASS
            ? {
                user: env.SMTP_USER,
                pass: env.SMTP_PASS,
              }
            : undefined,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });
      // E-mails go out in the language of the request that sends them (else DEFAULT_LOCALE)
      const send = this.transporter.sendMail.bind(this.transporter);
      this.transporter.sendMail = ((options: SendMailOptions) =>
        send(localizeMail(options, currentLocale()))) as Transporter['sendMail'];
    }

    return this.transporter;
  }

  private static getFromAddress(): string {
    const from = env.SMTP_FROM || 'kzzt@localhost';
    return from.includes('<') ? from.replace(/.*<([^>]+)>.*/, '$1').trim() : from.trim();
  }

  /**
   * Sends the address confirmation email to a new user
   */
  static async sendVerificationEmail(
    email: string,
    username: string,
    token: string,
  ): Promise<void> {
    const baseUrl = env.CLIENT_URL.replace(/\/+$/, '');
    const verifyUrl = `${baseUrl}/verify-email?token=${token}`;

    const transporter = this.getTransporter();

    if (!transporter) {
      console.warn(
        '⚠️ [SMTP NON CONFIGURÉ] Aucun serveur SMTP défini dans .env (SMTP_HOST manquant).',
      );
      console.warn(`🔗 [LIEN DE VÉRIFICATION GÉNÉRÉ] Pour tester l'activation de ${email} :`);
      console.warn(`👉 ${verifyUrl}`);
      return;
    }

    const htmlContent = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>KZZT // VÉRIFICATION DE COMPTE</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <style>
    :root {
      color-scheme: dark;
      supported-color-schemes: dark;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #0b0c10 !important;
      color: #ffffff !important;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    }
  </style>
</head>
<body bgcolor="#0b0c10" style="margin: 0; padding: 0; background-color: #0b0c10; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #ffffff;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#0b0c10" style="background-color: #0b0c10; padding: 40px 10px;">
    <tr>
      <td align="center" bgcolor="#0b0c10">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#141620" style="max-width: 540px; background-color: #141620; border: 1px solid #262a39; border-top: 3px solid #00f59b; box-shadow: 0 15px 35px rgba(0,0,0,0.5);">
          <!-- Header -->
          <tr>
            <td bgcolor="#141620" style="padding: 35px 35px 20px 35px; text-align: left; background-color: #141620;">
              <div style="font-size: 24px; font-weight: 800; letter-spacing: 2px; color: #ffffff; text-transform: uppercase;">
                KZZT<span style="color: #00f59b;">&gt;&gt;</span>
              </div>
              <div style="font-size: 10px; color: #00f59b; letter-spacing: 2px; text-transform: uppercase; margin-top: 4px; font-family: monospace;">
                PRIVATE FREQUENCY
              </div>
            </td>
          </tr>

          <!-- Contenu Principal -->
          <tr>
            <td bgcolor="#141620" style="padding: 10px 35px 30px 35px; text-align: left; background-color: #141620;">
              <h1 style="font-size: 18px; font-weight: 700; color: #ffffff; margin-bottom: 15px; text-transform: uppercase; font-family: monospace;">
                // INITIALISATION DU NOEUD UTILISATEUR
              </h1>
              
              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 20px;">
                Bonjour <strong style="color: #ffffff;">${escape(username)}</strong>,
              </p>
              
              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 25px;">
                Une demande d'accès au terminal KZZT a été enregistrée avec cette adresse. Pour des raisons strictes de sécurité et de filtrage, vous devez valider votre identité avant de pouvoir rejoindre le réseau.
              </p>

              <!-- Bouton d'action sécurisé (compatible tous clients dont Proton Mail) -->
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin: 30px auto;">
                <tr>
                  <td align="center" bgcolor="#00f59b" style="background-color: #00f59b !important; border-radius: 2px; padding: 0;">
                    <a href="${verifyUrl}" target="_blank" style="display: block; background-color: #00f59b !important; color: #08090c !important; text-decoration: none !important; padding: 15px 35px; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; font-family: monospace; border: 1px solid #00f59b; border-radius: 2px;">
                      <span style="color: #08090c !important; text-decoration: none !important; font-weight: 800; font-family: monospace;">&gt; CONFIRMER MON ADRESSE EMAIL</span>
                    </a>
                  </td>
                </tr>
              </table>

              <p style="font-size: 12px; line-height: 1.5; color: #585b6a; margin-top: 25px; font-family: monospace;">
                Ce lien de vérification expirera automatiquement dans <strong>24 heures</strong>.<br>
                Si le bouton ne fonctionne pas, copiez-collez ce lien direct :<br>
                <a href="${verifyUrl}" target="_blank" style="color: #00f59b !important; text-decoration: underline !important; word-break: break-all;">
                  <span style="color: #00f59b !important; text-decoration: underline !important; word-break: break-all;">${verifyUrl}</span>
                </a>
              </p>
            </td>
          </tr>

          <!-- Footer Sécurité -->
          <tr>
            <td bgcolor="#0f1017" style="padding: 20px 35px; background-color: #0f1017; border-top: 1px solid #1f2331; text-align: center;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="vertical-align: top;">
                    <p style="font-size: 9px; color: #4b4e60; line-height: 1.7; margin: 0; font-family: monospace; text-align: center;">Ce message a été généré automatiquement par le protocole de sécurité KZZT.<br>Si vous n'êtes pas à l'origine de cette demande, ignorez cet email en toute sécurité.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const fromAddress = this.getFromAddress();
    const domain = fromAddress.split('@')[1] || 'localhost';
    const messageId = `<kzzt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@${domain}>`;

    await transporter.sendMail({
      from: {
        name: 'KZZT',
        address: fromAddress,
      },
      replyTo: fromAddress,
      to: email,
      subject: `Confirmation de votre compte KZZT`,
      text: `Bonjour ${username},\n\nBienvenue sur KZZT.\nVeuillez confirmer votre adresse email pour activer votre compte en ouvrant le lien suivant :\n${verifyUrl}\n\nCe lien expire dans 24 heures.\nSi vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet email en toute sécurité.`,
      html: htmlContent,
      messageId: messageId,
      headers: {
        'X-Entity-Ref-ID': token,
        'Auto-Submitted': 'auto-generated',
        'X-Auto-Response-Suppress': 'All',
      },
    });

    console.log(`✉️ Email de vérification envoyé avec succès à ${email}`);
  }

  /**
   * Sends the password reset email
   */
  static async sendPasswordResetEmail(
    email: string,
    username: string,
    token: string,
  ): Promise<void> {
    const baseUrl = env.CLIENT_URL.replace(/\/+$/, '');
    const resetUrl = `${baseUrl}/reset-password?token=${token}`;

    const transporter = this.getTransporter();

    if (!transporter) {
      console.warn(
        '⚠️ [SMTP NON CONFIGURÉ] Aucun serveur SMTP défini dans .env (SMTP_HOST manquant).',
      );
      console.warn(`🔗 [LIEN DE RÉINITIALISATION GÉNÉRÉ] Pour ${email} :`);
      console.warn(`👉 ${resetUrl}`);
      return;
    }

    const htmlContent = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>KZZT // RÉINITIALISATION DE MOT DE PASSE</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <style>
    :root {
      color-scheme: dark;
      supported-color-schemes: dark;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #0b0c10 !important;
      color: #ffffff !important;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    }
  </style>
</head>
<body bgcolor="#0b0c10" style="margin: 0; padding: 0; background-color: #0b0c10; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #ffffff;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#0b0c10" style="background-color: #0b0c10; padding: 40px 10px;">
    <tr>
      <td align="center" bgcolor="#0b0c10">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#141620" style="max-width: 540px; background-color: #141620; border: 1px solid #262a39; border-top: 3px solid #00f59b; box-shadow: 0 15px 35px rgba(0,0,0,0.5);">
          <!-- Header -->
          <tr>
            <td bgcolor="#141620" style="padding: 35px 35px 20px 35px; text-align: left; background-color: #141620;">
              <div style="font-size: 24px; font-weight: 800; letter-spacing: 2px; color: #ffffff; text-transform: uppercase;">
                KZZT<span style="color: #00f59b;">&gt;&gt;</span>
              </div>
              <div style="font-size: 10px; color: #00f59b; letter-spacing: 2px; text-transform: uppercase; margin-top: 4px; font-family: monospace;">
                PRIVATE FREQUENCY
              </div>
            </td>
          </tr>

          <!-- Contenu Principal -->
          <tr>
            <td bgcolor="#141620" style="padding: 10px 35px 30px 35px; text-align: left; background-color: #141620;">
              <h1 style="font-size: 18px; font-weight: 700; color: #ffffff; margin-bottom: 15px; text-transform: uppercase; font-family: monospace;">
                // RÉINITIALISATION DE VOTRE MOT DE PASSE
              </h1>
              
              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 20px;">
                Bonjour <strong style="color: #ffffff;">${escape(username)}</strong>,
              </p>
              
              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 25px;">
                Une demande de réinitialisation de mot de passe a été initiée pour votre compte sur le réseau KZZT. Si vous êtes à l'origine de cette demande, vous pouvez définir un nouveau mot de passe sécurisé en cliquant ci-dessous :
              </p>

              <!-- Bouton d'action sécurisé (compatible tous clients dont Proton Mail) -->
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin: 30px auto;">
                <tr>
                  <td align="center" bgcolor="#00f59b" style="background-color: #00f59b !important; border-radius: 2px; padding: 0;">
                    <a href="${resetUrl}" target="_blank" style="display: block; background-color: #00f59b !important; color: #08090c !important; text-decoration: none !important; padding: 15px 35px; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; font-family: monospace; border: 1px solid #00f59b; border-radius: 2px;">
                      <span style="color: #08090c !important; text-decoration: none !important; font-weight: 800; font-family: monospace;">&gt; RÉINITIALISER MON MOT DE PASSE</span>
                    </a>
                  </td>
                </tr>
              </table>

              <p style="font-size: 12px; line-height: 1.5; color: #585b6a; margin-top: 25px; font-family: monospace;">
                Ce lien de réinitialisation expirera dans <strong>1 heure</strong>.<br>
                Si le bouton ne fonctionne pas, copiez-collez ce lien direct :<br>
                <a href="${resetUrl}" target="_blank" style="color: #00f59b !important; text-decoration: underline !important; word-break: break-all;">
                  <span style="color: #00f59b !important; text-decoration: underline !important; word-break: break-all;">${resetUrl}</span>
                </a>
              </p>
            </td>
          </tr>

          <!-- Footer Sécurité -->
          <tr>
            <td bgcolor="#0f1017" style="padding: 20px 35px; background-color: #0f1017; border-top: 1px solid #1f2331; text-align: center;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="vertical-align: top;">
                    <p style="font-size: 9px; color: #4b4e60; line-height: 1.7; margin: 0; font-family: monospace; text-align: center;">Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.<br>Votre mot de passe actuel reste intact et protégé.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const fromAddress = this.getFromAddress();
    const domain = fromAddress.split('@')[1] || 'localhost';
    const messageId = `<kzzt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@${domain}>`;

    await transporter.sendMail({
      from: {
        name: 'KZZT',
        address: fromAddress,
      },
      replyTo: fromAddress,
      to: email,
      subject: `Réinitialisation de votre mot de passe KZZT`,
      text: `Bonjour ${username},\n\nUne demande de réinitialisation de mot de passe a été initiée pour votre compte KZZT.\nVeuillez ouvrir le lien suivant pour définir un nouveau mot de passe :\n${resetUrl}\n\nCe lien expire dans 1 heure.\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail en toute sécurité.`,
      html: htmlContent,
      messageId: messageId,
      headers: {
        'X-Entity-Ref-ID': token,
        'Auto-Submitted': 'auto-generated',
        'X-Auto-Response-Suppress': 'All',
      },
    });

    console.log(`✉️ Email de réinitialisation de mot de passe envoyé avec succès à ${email}`);
  }

  /**
   * Sends the 6-character code that confirms an email address change
   */
  static async sendEmailChangeVerificationCode(
    email: string,
    username: string,
    code: string,
    target: 'current' | 'new' = 'current',
  ): Promise<void> {
    const transporter = this.getTransporter();
    const isNewAddress = target === 'new';
    const intro = isNewAddress
      ? "Cette adresse a été indiquée comme nouvelle adresse e-mail d'un compte KZZT. Pour confirmer qu'elle vous appartient et finaliser le changement, saisissez le code de vérification suivant :"
      : "Une demande de modification d'adresse e-mail a été initiée depuis votre terminal KZZT. Pour confirmer votre identité et autoriser ce changement, saisissez le code de vérification suivant :";
    const ignoreNotice = isNewAddress
      ? "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.\nL'adresse ne sera pas associée au compte sans ce code."
      : "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail.\nVotre adresse actuelle reste protégée.";

    if (!transporter) {
      console.warn(
        '⚠️ [SMTP NON CONFIGURÉ] Aucun serveur SMTP défini dans .env (SMTP_HOST manquant).',
      );
      console.warn(`🔑 [CODE DE SÉCURITÉ DE MODIFICATION D'EMAIL POUR ${email}] : ${code}`);
      return;
    }

    const htmlContent = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>KZZT // CODE DE VÉRIFICATION</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <style>
    :root {
      color-scheme: dark;
      supported-color-schemes: dark;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #0b0c10 !important;
      color: #ffffff !important;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    }
  </style>
</head>
<body bgcolor="#0b0c10" style="margin: 0; padding: 0; background-color: #0b0c10; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #ffffff;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#0b0c10" style="background-color: #0b0c10; padding: 40px 10px;">
    <tr>
      <td align="center" bgcolor="#0b0c10">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#141620" style="max-width: 540px; background-color: #141620; border: 1px solid #262a39; border-top: 3px solid #00f59b; box-shadow: 0 15px 35px rgba(0,0,0,0.5);">
          <!-- Header -->
          <tr>
            <td bgcolor="#141620" style="padding: 35px 35px 20px 35px; text-align: left; background-color: #141620;">
              <div style="font-size: 24px; font-weight: 800; letter-spacing: 2px; color: #ffffff; text-transform: uppercase;">
                KZZT<span style="color: #00f59b;">&gt;&gt;</span>
              </div>
              <div style="font-size: 10px; color: #00f59b; letter-spacing: 2px; text-transform: uppercase; margin-top: 4px; font-family: monospace;">
                PRIVATE FREQUENCY
              </div>
            </td>
          </tr>

          <!-- Contenu Principal -->
          <tr>
            <td bgcolor="#141620" style="padding: 10px 35px 30px 35px; text-align: left; background-color: #141620;">
              <h1 style="font-size: 18px; font-weight: 700; color: #ffffff; margin-bottom: 15px; text-transform: uppercase; font-family: monospace;">
                // CODE DE VÉRIFICATION DU COMPTE
              </h1>
              
              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 20px;">
                Bonjour <strong style="color: #ffffff;">${escape(username)}</strong>,
              </p>
              
              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 25px;">
                ${intro}
              </p>

              <!-- Boîtier de code néon cyber -->
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin: 25px 0;">
                <tr>
                  <td align="center" bgcolor="#090a0f" style="background-color: #090a0f; border: 2px dashed #00f59b; padding: 25px; border-radius: 4px;">
                    <div style="font-size: 11px; color: #717588; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 10px; font-family: monospace;">
                      // CODE DE VÉRIFICATION //
                    </div>
                    <div style="font-size: 34px; font-weight: 800; letter-spacing: 10px; color: #00f59b; font-family: 'Courier New', Courier, monospace;">
                      ${code}
                    </div>
                  </td>
                </tr>
              </table>

              <p style="font-size: 12px; line-height: 1.5; color: #585b6a; margin-top: 25px; font-family: monospace;">
                Ce code expirera automatiquement dans <strong>15 minutes</strong>.<br>
                Ne partagez jamais ce code. L'équipe KZZT ne vous le demandera jamais.
              </p>
            </td>
          </tr>

          <!-- Footer Sécurité -->
          <tr>
            <td bgcolor="#0f1017" style="padding: 20px 35px; background-color: #0f1017; border-top: 1px solid #1f2331; text-align: center;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="vertical-align: top;">
                    <p style="font-size: 9px; color: #4b4e60; line-height: 1.7; margin: 0; font-family: monospace; text-align: center;">${ignoreNotice.replace('\n', '<br>')}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const fromAddress = this.getFromAddress();
    const domain = fromAddress.split('@')[1] || 'localhost';
    const messageId = `<kzzt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@${domain}>`;

    await transporter.sendMail({
      from: {
        name: 'KZZT',
        address: fromAddress,
      },
      replyTo: fromAddress,
      to: email,
      subject: `KZZT // Le code de vérification est ${code}`,
      text: `Bonjour ${username},\n\n${intro}\n\n${code}\n\nCe code expire dans 15 minutes.\n${ignoreNotice}`,
      html: htmlContent,
      messageId: messageId,
      headers: {
        'X-Entity-Ref-ID': `kzzt-code-${Date.now()}`,
        'Auto-Submitted': 'auto-generated',
        'X-Auto-Response-Suppress': 'All',
      },
    });

    console.log(`✉️ Code de changement d'email envoyé avec succès à ${email}`);
  }

  /**
   * Notice sent to the old email address after a successful change
   */
  static async sendEmailChangedNotification(
    oldEmail: string,
    username: string,
    newEmail: string,
  ): Promise<void> {
    const transporter = this.getTransporter();
    if (!transporter) return;

    const fromAddress = this.getFromAddress();
    const domain = fromAddress.split('@')[1] || 'localhost';
    const messageId = `<kzzt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@${domain}>`;

    // Split the address to insert an invisible separator (stops mail clients from turning it into a blue link)
    const [userPart, domainPart] = newEmail.includes('@') ? newEmail.split('@') : [newEmail, ''];

    const htmlContent = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>KZZT // MODIFICATION D'EMAIL EFFECTUÉE</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <style>
    :root {
      color-scheme: dark;
      supported-color-schemes: dark;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #0b0c10 !important;
      color: #ffffff !important;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    }
    a, a:link, a:visited, a[href^="mailto:"] {
      color: #00f59b !important;
      text-decoration: none !important;
      pointer-events: none !important;
      cursor: default !important;
    }
  </style>
</head>
<body bgcolor="#0b0c10" style="margin: 0; padding: 0; background-color: #0b0c10; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #ffffff;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#0b0c10" style="background-color: #0b0c10; padding: 40px 10px;">
    <tr>
      <td align="center" bgcolor="#0b0c10">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#141620" style="max-width: 540px; background-color: #141620; border: 1px solid #262a39; border-top: 3px solid #00f59b; box-shadow: 0 15px 35px rgba(0,0,0,0.5);">
          <!-- Header -->
          <tr>
            <td bgcolor="#141620" style="padding: 35px 35px 20px 35px; text-align: left; background-color: #141620;">
              <div style="font-size: 24px; font-weight: 800; letter-spacing: 2px; color: #ffffff; text-transform: uppercase;">
                KZZT<span style="color: #00f59b;">&gt;&gt;</span>
              </div>
              <div style="font-size: 10px; color: #00f59b; letter-spacing: 2px; text-transform: uppercase; margin-top: 4px; font-family: monospace;">
                PRIVATE FREQUENCY
              </div>
            </td>
          </tr>

          <!-- Contenu Principal -->
          <tr>
            <td bgcolor="#141620" style="padding: 10px 35px 30px 35px; text-align: left; background-color: #141620;">
              <h1 style="font-size: 18px; font-weight: 700; color: #ffffff; margin-bottom: 15px; text-transform: uppercase; font-family: monospace;">
                // NOTIFICATION DE SÉCURITÉ
              </h1>
              
              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 20px;">
                Bonjour <strong style="color: #ffffff;">${escape(username)}</strong>,
              </p>
              
              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 20px;">
                L'adresse e-mail associée à votre compte KZZT a été modifiée avec succès.
              </p>

              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin: 20px 0;">
                <tr>
                  <td bgcolor="#090a0f" style="background-color: #090a0f; border: 1px solid #262a39; padding: 18px; border-radius: 4px;">
                    <div style="font-size: 11px; color: #717588; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 8px; font-family: monospace;">
                      NOUVELLE ADRESSE CONFIGURÉE :
                    </div>
                    <div style="font-size: 15px; font-weight: 700; color: #00f59b !important; font-family: monospace; word-break: break-all;">
                      <span style="color: #00f59b !important; text-decoration: none !important; pointer-events: none; cursor: default;">${userPart}<span style="color: #00f59b !important;">&#64;</span>&#8203;${domainPart}</span>
                    </div>
                  </td>
                </tr>
              </table>

              <p style="font-size: 12px; line-height: 1.5; color: #585b6a; margin-top: 20px; font-family: monospace;">
                Si vous êtes à l'origine de cette modification, aucune autre action n'est requise.<br>
                Si vous n'êtes pas à l'origine de cette opération, contactez immédiatement l'administrateur système pour verrouiller votre compte.
              </p>
            </td>
          </tr>

          <!-- Footer Sécurité -->
          <tr>
            <td bgcolor="#0f1017" style="padding: 20px 35px; background-color: #0f1017; border-top: 1px solid #1f2331; text-align: center;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="vertical-align: top;">
                    <p style="font-size: 9px; color: #4b4e60; line-height: 1.7; margin: 0; font-family: monospace; text-align: center;">Alerte automatique générée par le protocole de sécurité KZZT.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    await transporter.sendMail({
      from: {
        name: 'KZZT',
        address: fromAddress,
      },
      replyTo: fromAddress,
      to: oldEmail,
      subject: `KZZT // Notification de sécurité : Adresse e-mail modifiée`,
      text: `Bonjour ${username},\n\nL'adresse e-mail associée à votre compte KZZT a été modifiée avec succès vers : ${newEmail}.\n\nSi vous êtes bien à l'origine de ce changement, aucune action n'est requise.\nSi vous n'êtes pas à l'origine de cette modification, contactez immédiatement l'administrateur.`,
      html: htmlContent,
      messageId: messageId,
      headers: {
        'X-Entity-Ref-ID': `kzzt-changed-${Date.now()}`,
        'Auto-Submitted': 'auto-generated',
        'X-Auto-Response-Suppress': 'All',
      },
    });
  }

  /**
   * Confirmation sent to the address of an account that was just deleted (GDPR)
   */
  static async sendAccountDeletedNotification(email: string, username: string): Promise<void> {
    const transporter = this.getTransporter();
    if (!transporter) {
      console.warn(
        `⚠️ [SMTP NON CONFIGURÉ] Confirmation de suppression du compte ${username} non envoyée à ${email}.`,
      );
      return;
    }

    const fromAddress = this.getFromAddress();
    const domain = fromAddress.split('@')[1] || 'localhost';
    const messageId = `<kzzt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@${domain}>`;

    const htmlContent = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>KZZT // COMPTE SUPPRIMÉ</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <style>
    :root {
      color-scheme: dark;
      supported-color-schemes: dark;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #0b0c10 !important;
      color: #ffffff !important;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    }
  </style>
</head>
<body bgcolor="#0b0c10" style="margin: 0; padding: 0; background-color: #0b0c10; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #ffffff;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#0b0c10" style="background-color: #0b0c10; padding: 40px 10px;">
    <tr>
      <td align="center" bgcolor="#0b0c10">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#141620" style="max-width: 540px; background-color: #141620; border: 1px solid #262a39; border-top: 3px solid #00f59b; box-shadow: 0 15px 35px rgba(0,0,0,0.5);">
          <!-- Header -->
          <tr>
            <td bgcolor="#141620" style="padding: 35px 35px 20px 35px; text-align: left; background-color: #141620;">
              <div style="font-size: 24px; font-weight: 800; letter-spacing: 2px; color: #ffffff; text-transform: uppercase;">
                KZZT<span style="color: #00f59b;">&gt;&gt;</span>
              </div>
              <div style="font-size: 10px; color: #00f59b; letter-spacing: 2px; text-transform: uppercase; margin-top: 4px; font-family: monospace;">
                PRIVATE FREQUENCY
              </div>
            </td>
          </tr>

          <!-- Contenu Principal -->
          <tr>
            <td bgcolor="#141620" style="padding: 10px 35px 30px 35px; text-align: left; background-color: #141620;">
              <h1 style="font-size: 18px; font-weight: 700; color: #ffffff; margin-bottom: 15px; text-transform: uppercase; font-family: monospace;">
                // COMPTE SUPPRIMÉ
              </h1>

              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 20px;">
                Bonjour <strong style="color: #ffffff;">${escape(username)}</strong>,
              </p>

              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin-bottom: 20px;">
                Votre compte KZZT a été supprimé. Vos messages privés, vos fichiers envoyés, vos amis et votre profil ont été effacés. Vos messages dans les salons restent visibles sous le nom « UTILISATEUR SUPPRIMÉ ».
              </p>

              <p style="font-size: 12px; line-height: 1.5; color: #585b6a; margin-top: 20px; font-family: monospace;">
                Les sauvegardes chiffrées du service expirent au plus tard 30 jours après cette suppression.<br>
                Si vous n'êtes pas à l'origine de cette opération, contactez immédiatement l'administrateur système.
              </p>
            </td>
          </tr>

          <!-- Footer Sécurité -->
          <tr>
            <td bgcolor="#0f1017" style="padding: 20px 35px; background-color: #0f1017; border-top: 1px solid #1f2331; text-align: center;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="vertical-align: top;">
                    <p style="font-size: 9px; color: #4b4e60; line-height: 1.7; margin: 0; font-family: monospace; text-align: center;">Alerte automatique générée par le protocole de sécurité KZZT.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    await transporter.sendMail({
      from: {
        name: 'KZZT',
        address: fromAddress,
      },
      replyTo: fromAddress,
      to: email,
      subject: 'KZZT // Votre compte a été supprimé',
      text: `Bonjour ${username},\n\nVotre compte KZZT a été supprimé. Vos messages privés, vos fichiers envoyés, vos amis et votre profil ont été effacés. Vos messages dans les salons restent visibles sous le nom « UTILISATEUR SUPPRIMÉ ».\n\nLes sauvegardes chiffrées du service expirent au plus tard 30 jours après cette suppression.\nSi vous n'êtes pas à l'origine de cette opération, contactez immédiatement l'administrateur système.`,
      html: htmlContent,
      messageId: messageId,
      headers: {
        'X-Entity-Ref-ID': `kzzt-deleted-${Date.now()}`,
        'Auto-Submitted': 'auto-generated',
        'X-Auto-Response-Suppress': 'All',
      },
    });
  }

  /**
   * Generic security alert (two-factor authentication turned on, off, reset…)
   */
  static async sendSecurityNotice(
    email: string,
    username: string,
    title: string,
    paragraphs: string[],
  ): Promise<void> {
    title = translate(title);
    paragraphs = paragraphs.map((p) => translate(p));
    const transporter = this.getTransporter();
    if (!transporter) {
      console.warn(`⚠️ [SMTP NON CONFIGURÉ] Alerte « ${title} » non envoyée à ${email}.`);
      return;
    }
    const fromAddress = this.getFromAddress();
    const domain = fromAddress.split('@')[1] || 'localhost';
    const messageId = `<kzzt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@${domain}>`;
    const body = paragraphs
      .map(
        (p) =>
          `<p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin: 0 0 16px 0;">${escape(p)}</p>`,
      )
      .join('');

    const htmlContent = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>KZZT // ${escape(title)}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
</head>
<body bgcolor="#0b0c10" style="margin: 0; padding: 0; background-color: #0b0c10; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #ffffff;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#0b0c10" style="background-color: #0b0c10; padding: 40px 10px;">
    <tr>
      <td align="center" bgcolor="#0b0c10">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#141620" style="max-width: 540px; background-color: #141620; border: 1px solid #262a39; border-top: 3px solid #00f59b;">
          <tr>
            <td style="padding: 35px 35px 20px 35px;">
              <div style="font-size: 24px; font-weight: 800; letter-spacing: 2px; color: #ffffff;">KZZT<span style="color: #00f59b;">&gt;&gt;</span></div>
              <div style="font-size: 10px; color: #00f59b; letter-spacing: 2px; margin-top: 4px; font-family: monospace;">PRIVATE FREQUENCY</div>
            </td>
          </tr>
          <tr>
            <td style="padding: 10px 35px 30px 35px;">
              <h1 style="font-size: 18px; font-weight: 700; color: #ffffff; margin: 0 0 15px 0; font-family: monospace;">// ${escape(title)}</h1>
              <p style="font-size: 14px; line-height: 1.6; color: #a1a4b6; margin: 0 0 16px 0;">Bonjour <strong style="color: #ffffff;">${escape(username)}</strong>,</p>
              ${body}
            </td>
          </tr>
          <tr>
            <td bgcolor="#0f1017" style="padding: 20px 35px; border-top: 1px solid #1f2331;">
              <p style="font-size: 9px; color: #4b4e60; line-height: 1.7; margin: 0; font-family: monospace; text-align: center;">Alerte automatique générée par le protocole de sécurité KZZT.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    await transporter.sendMail({
      from: { name: 'KZZT', address: fromAddress },
      replyTo: fromAddress,
      to: email,
      subject: `KZZT // ${title.charAt(0)}${title.slice(1).toLowerCase()}`,
      text: `Bonjour ${username},\n\n${paragraphs.join('\n\n')}\n\nAlerte automatique générée par le protocole de sécurité KZZT.`,
      html: htmlContent,
      messageId,
      headers: { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' },
    });
  }
}
