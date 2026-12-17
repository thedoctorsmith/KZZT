import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { SendMailOptions } from 'nodemailer';

const sent: SendMailOptions[] = [];
vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({
      sendMail: async (options: SendMailOptions) => {
        sent.push(options);
        return {};
      },
    }),
  },
}));

describe('e-mails in English', () => {
  let MailService: typeof import('../services/mail.service.js').MailService;
  let runWithLocale: typeof import('./index.js').runWithLocale;

  beforeAll(async () => {
    process.env.SMTP_HOST = 'smtp.test';
    ({ MailService } = await import('../services/mail.service.js'));
    ({ runWithLocale } = await import('./index.js'));
  });

  it('leaves no French in any template', async () => {
    await runWithLocale('en', async () => {
      await MailService.sendVerificationEmail('a@b.test', 'neo', 'tok');
      await MailService.sendPasswordResetEmail('a@b.test', 'neo', 'tok');
      await MailService.sendEmailChangeVerificationCode('a@b.test', 'neo', 'ABC123', 'current');
      await MailService.sendEmailChangeVerificationCode('a@b.test', 'neo', 'ABC123', 'new');
      await MailService.sendEmailChangedNotification('a@b.test', 'neo', 'new@b.test');
      await MailService.sendAccountDeletedNotification('a@b.test', 'neo');
      await MailService.sendSecurityNotice('a@b.test', 'neo', 'DOUBLE AUTHENTIFICATION ACTIVÉE', [
        'Vos autres appareils ont été déconnectés.',
      ]);
    });
    expect(sent).toHaveLength(7);
    for (const mail of sent) {
      // HTML comments are not shown to the reader
      const all = `${mail.subject}\n${mail.text}\n${mail.html}`.replace(/<!--[\s\S]*?-->/g, '');
      expect(all, String(mail.subject)).not.toMatch(/[àâéèêîôûç]|Bonjour|Si vous/i);
    }
  });
});
