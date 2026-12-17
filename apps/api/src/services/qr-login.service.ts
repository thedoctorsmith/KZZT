import crypto from 'crypto';
import QRCode from 'qrcode';
import { and, eq, inArray, lt } from 'drizzle-orm';
import { db, schema } from '../db/index.js';
import { env } from '../config/env.js';
import { ALLOWED_ORIGINS } from '../config/origins.js';
import { AuthService } from './auth.service.js';
import { MailService } from './mail.service.js';
import { UserError } from '../config/publicError.js';

/**
 * QR code sign-in (Steam style):
 * 1. the computer requests a code (start) and shows it as a QR; it keeps a second secret to itself (pollToken);
 * 2. an already signed-in phone reads the QR (scan), sees which device is asking for access, then approves or refuses;
 * 3. the computer polls the server with its secret (poll) and gets its session once approved.
 * Reading the QR is therefore not enough to steal the session: the secret left on the computer is needed too.
 */

/** Lifetime of a displayed code (the computer asks for a new one when it expires). */
export const QR_LOGIN_TTL_MS = 2 * 60_000;
/** Time the computer has to pick up its session after approval. */
const QR_LOGIN_CLAIM_MS = 60_000;
/** Once scanned, time to sign in on the phone and then answer. */
const QR_LOGIN_SCANNED_MS = 5 * 60_000;

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('base64url');

/** "Mac · App de bureau KZZT", "Windows · Firefox"… (a hint: helps spot a suspicious request). */
export function describeDevice(
  userAgent: string | undefined,
  client: 'desktop' | 'browser',
): string {
  const ua = userAgent ?? '';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /iPhone|iPad/i.test(ua)
      ? 'iPhone / iPad'
      : /Android/i.test(ua)
        ? 'Android'
        : /Mac OS X|Macintosh/i.test(ua)
          ? 'Mac'
          : /Linux|X11/i.test(ua)
            ? 'Linux'
            : 'Ordinateur';
  const app =
    client === 'desktop'
      ? 'App de bureau KZZT'
      : /Edg\//.test(ua)
        ? 'Edge'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Chrome\//.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : 'Navigateur';
  return `${os} · ${app}`;
}

/** Address of the approval page: the origin of the app showing the QR if known, otherwise the public domain. */
function approvalBase(origin: string | undefined): string {
  if (
    origin &&
    /^https?:\/\//.test(origin) &&
    ALLOWED_ORIGINS.has(origin) &&
    !origin.includes('tauri')
  )
    return origin;
  return env.CLIENT_URL;
}

type QrRow = typeof schema.qrLoginRequests.$inferSelect;

async function findUsable(code: string): Promise<QrRow> {
  const row = await db.query.qrLoginRequests.findFirst({
    where: eq(schema.qrLoginRequests.codeHash, sha256(code)),
  });
  if (!row || row.expiresAt < new Date() || !['pending', 'scanned'].includes(row.status)) {
    throw new UserError(
      'Ce code QR a expiré ou a déjà servi. Affichez-en un nouveau sur l’ordinateur.',
      410,
    );
  }
  return row;
}

export class QrLoginService {
  /** New code for the computer's sign-in screen. */
  static async start(opts: {
    userAgent?: string;
    client: 'desktop' | 'browser';
    ip: string;
    origin?: string;
  }) {
    // Cleanup: requests expired more than 10 minutes ago
    await db
      .delete(schema.qrLoginRequests)
      .where(lt(schema.qrLoginRequests.expiresAt, new Date(Date.now() - 10 * 60_000)));

    const code = randomToken();
    const pollToken = randomToken();
    const expiresAt = new Date(Date.now() + QR_LOGIN_TTL_MS);
    await db.insert(schema.qrLoginRequests).values({
      codeHash: sha256(code),
      pollHash: sha256(pollToken),
      device: describeDevice(opts.userAgent, opts.client).slice(0, 120),
      ip: opts.ip.slice(0, 64),
      expiresAt,
    });

    // The code is after "#": it never reaches the server or the logs when the link is opened
    const url = `${approvalBase(opts.origin)}/app/qr#${code}`;
    const svg = await QRCode.toString(url, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 2,
      color: { dark: '#0b0d14', light: '#e8ecf5' },
    });
    return {
      pollToken,
      expiresAt: expiresAt.toISOString(),
      qrImage: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
    };
  }

  /**
   * Code read (link opened on the phone, signed in or not yet): the computer shows "Code scanné"
   * and the code is extended, giving time to sign in and then answer.
   */
  private static async markScanned(row: QrRow) {
    if (row.status !== 'pending') return;
    await db
      .update(schema.qrLoginRequests)
      .set({ status: 'scanned', expiresAt: new Date(Date.now() + QR_LOGIN_SCANNED_MS) })
      .where(
        and(eq(schema.qrLoginRequests.id, row.id), eq(schema.qrLoginRequests.status, 'pending')),
      );
  }

  /** Link opened on a phone that is not signed in yet: the code is kept without revealing anything. */
  static async hold(code: string) {
    await this.markScanned(await findUsable(code));
  }

  /** The signed-in phone read the code: tell it which device is asking for access. */
  static async scan(code: string) {
    const row = await findUsable(code);
    await this.markScanned(row);
    return { device: row.device, ip: row.ip, createdAt: row.createdAt.toISOString() };
  }

  /** The phone's answer (signed-in account = the one that will be opened on the computer). */
  static async decide(code: string, userId: string, approve: boolean) {
    const row = await findUsable(code);
    const [updated] = await db
      .update(schema.qrLoginRequests)
      .set(
        approve
          ? {
              status: 'approved',
              approvedBy: userId,
              expiresAt: new Date(Date.now() + QR_LOGIN_CLAIM_MS),
            }
          : { status: 'refused' },
      )
      .where(
        and(
          eq(schema.qrLoginRequests.id, row.id),
          inArray(schema.qrLoginRequests.status, ['pending', 'scanned']),
        ),
      )
      .returning({ id: schema.qrLoginRequests.id });
    if (!updated) throw new UserError('Ce code QR a déjà servi.', 410);
  }

  /** The computer is waiting: status of its request, and its session once approved (only once). */
  static async poll(pollToken: string, deviceKey: string) {
    const row = await db.query.qrLoginRequests.findFirst({
      where: eq(schema.qrLoginRequests.pollHash, sha256(pollToken)),
    });
    if (!row) return { status: 'expired' as const };
    if (row.status === 'refused') return { status: 'refused' as const };
    if (row.expiresAt < new Date() || row.status === 'consumed')
      return { status: 'expired' as const };
    if (row.status !== 'approved' || !row.approvedBy)
      return { status: row.status as 'pending' | 'scanned' };

    // Atomic consumption: two simultaneous calls cannot open two sessions
    const [claimed] = await db
      .update(schema.qrLoginRequests)
      .set({ status: 'consumed' })
      .where(
        and(eq(schema.qrLoginRequests.id, row.id), eq(schema.qrLoginRequests.status, 'approved')),
      )
      .returning({ id: schema.qrLoginRequests.id });
    if (!claimed) return { status: 'expired' as const };

    const user = await db.query.users.findFirst({ where: eq(schema.users.id, row.approvedBy) });
    if (!user || user.deletedAt) return { status: 'expired' as const };
    // The QR e-mail below already warns about this sign-in
    const session = await AuthService.createSession(
      user,
      row.ip,
      `code QR, ${row.device}`,
      { label: row.device, key: deviceKey },
      {
        alertNewDevice: false,
      },
    );

    void MailService.sendSecurityNotice(
      user.email,
      user.username,
      'NOUVELLE CONNEXION PAR CODE QR',
      [
        `Votre compte vient d’être ouvert sur : ${row.device} (adresse IP ${row.ip}), après approbation depuis un appareil déjà connecté.`,
        'Si ce n’est pas vous, changez votre mot de passe dans Paramètres › Compte & Sécurité et ne scannez jamais un code QR qu’on vous a envoyé.',
      ],
    ).catch(() => {});

    return { status: 'approved' as const, ...session };
  }
}
