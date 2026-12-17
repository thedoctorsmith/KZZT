import { and, eq, gt, sql } from 'drizzle-orm';
import { isDisposableEmail } from 'disposable-email-domains-js';
import {
  DEFAULT_DAILY_REGISTRATION_CAP,
  INVITE_QUOTA_LIMIT,
  INVITE_QUOTA_WINDOW_DAYS,
  REGISTRATIONS_PER_IP_PER_DAY,
  REGISTRATION_MODES,
  type InviteQuota,
  type RegistrationMode,
} from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { redis } from '../redis/index.js';
import { SecurityAlertService } from './security-alert.service.js';
import { UserError } from '../config/publicError.js';

// Historical name: was true/false before the three modes (false = closed, true = invite-only)
const MODE_KEY = 'registrations_open';
const DAILY_CAP_KEY = 'daily_registration_cap';
const DAY_MS = 24 * 60 * 60 * 1000;
// Past this, a Telegram message warns of a wave of sign-ups (at most one alert per hour)
const SPIKE_PER_HOUR = 20;
export const REGISTRATIONS_CLOSED_MESSAGE =
  'Les inscriptions sont momentanément fermées. Réessayez plus tard.';
const ipKey = (ip: string) => `registrations:ip:${ip}`;

/**
 * Rules for joining the network: registration mode (console setting), caps on new
 * accounts (platform and IP address), disposable addresses refused, and a limit on new accounts
 * a member can bring in through their links over a rolling period.
 */
export class InvitePolicyService {
  private static async getSetting(key: string): Promise<unknown> {
    const row = await db.query.platformSettings.findFirst({
      where: eq(schema.platformSettings.key, key),
    });
    return row?.value;
  }

  private static async setSetting(key: string, value: unknown, adminId: string): Promise<void> {
    await db
      .insert(schema.platformSettings)
      .values({ key, value, updatedBy: adminId })
      .onConflictDoUpdate({
        target: schema.platformSettings.key,
        set: { value, updatedBy: adminId, updatedAt: new Date() },
      });
  }

  /** Invite-only as long as the administration has not set anything. */
  static async getMode(): Promise<RegistrationMode> {
    const value = await this.getSetting(MODE_KEY);
    if (REGISTRATION_MODES.includes(value as RegistrationMode)) return value as RegistrationMode;
    return value === false ? 'closed' : 'invite';
  }

  static setMode(mode: RegistrationMode, adminId: string): Promise<void> {
    return this.setSetting(MODE_KEY, mode, adminId);
  }

  static async getDailyCap(): Promise<number> {
    const value = await this.getSetting(DAILY_CAP_KEY);
    return typeof value === 'number' ? value : DEFAULT_DAILY_REGISTRATION_CAP;
  }

  static setDailyCap(cap: number, adminId: string): Promise<void> {
    return this.setSetting(DAILY_CAP_KEY, cap, adminId);
  }

  static async countLast24h(): Promise<number> {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(gt(schema.users.createdAt, new Date(Date.now() - DAY_MS)));
    return row?.n ?? 0;
  }

  /**
   * Checks common to every sign-up except the master code: disposable address, platform
   * cap and per-IP cap (throws a readable error otherwise).
   */
  static async assertCanCreateAccount(email: string, ip: string): Promise<void> {
    this.assertNotDisposable(email);
    const cap = await this.getDailyCap();
    if ((await this.countLast24h()) >= cap) {
      void SecurityAlertService.notify(
        'registration-cap',
        `Plafond d'inscriptions atteint (${cap} sur 24 h) : les nouvelles inscriptions sont refusées. Console › Vue d'ensemble pour le relever ou fermer.`,
      );
      throw new UserError('Les inscriptions du jour sont complètes. Réessayez demain.');
    }
    if (Number(await redis.get(ipKey(ip))) >= REGISTRATIONS_PER_IP_PER_DAY) {
      throw new UserError(
        'Trop de comptes créés depuis cette connexion aujourd’hui. Réessayez demain.',
      );
    }
  }

  /** Counts a successful sign-up for the IP address (24 h window opened by the first account). */
  static async recordAccountCreated(ip: string): Promise<void> {
    const key = ipKey(ip);
    if ((await redis.incr(key)) === 1) await redis.expire(key, DAY_MS / 1000);
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(gt(schema.users.createdAt, new Date(Date.now() - 60 * 60 * 1000)));
    if ((row?.n ?? 0) >= SPIKE_PER_HOUR) {
      void SecurityAlertService.notify(
        'registration-spike',
        `Pic d'inscriptions : ${row!.n} nouveaux comptes en une heure. Console › Vue d'ensemble pour passer sur invitation ou fermer.`,
      );
    }
  }

  /** Disposable address refused (also when changing address, so sign-up cannot be bypassed). */
  static assertNotDisposable(email: string): void {
    if (isDisposableEmail(email)) {
      throw new UserError(
        'Les adresses e-mail jetables ne sont pas acceptées. Utilisez votre adresse habituelle.',
      );
    }
  }

  /** Start of the counted period: a rolling 7 days, or the last reset if it is more recent. */
  private static windowStart(resetAt: Date | null): Date {
    const start = new Date(Date.now() - INVITE_QUOTA_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    return resetAt && resetAt > start ? resetAt : start;
  }

  /** Quotas of several members in one query (console user list). */
  static async getQuotas(
    members: { id: string; isAdmin: boolean; inviteQuotaResetAt: Date | null }[],
  ): Promise<Map<string, InviteQuota>> {
    const since = this.windowStart(null);
    const rows = await db
      .select({ inviterId: schema.users.invitedById, createdAt: schema.users.createdAt })
      .from(schema.users)
      .where(gt(schema.users.createdAt, since));

    const result = new Map<string, InviteQuota>();
    for (const m of members) {
      const start = this.windowStart(m.inviteQuotaResetAt);
      const used = rows.filter((r) => r.inviterId === m.id && r.createdAt > start).length;
      result.set(m.id, {
        used,
        limit: INVITE_QUOTA_LIMIT,
        unlimited: m.isAdmin,
        windowDays: INVITE_QUOTA_WINDOW_DAYS,
      });
    }
    return result;
  }

  static async getQuota(userId: string): Promise<InviteQuota> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { isAdmin: true, inviteQuotaResetAt: true },
    });
    const isAdmin = Boolean(user?.isAdmin);
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.invitedById, userId),
          gt(schema.users.createdAt, this.windowStart(user?.inviteQuotaResetAt ?? null)),
        ),
      );
    return {
      used: row?.n ?? 0,
      limit: INVITE_QUOTA_LIMIT,
      unlimited: isAdmin,
      windowDays: INVITE_QUOTA_WINDOW_DAYS,
    };
  }

  /**
   * Checks that a sign-up through a member's link is possible (throws a readable error otherwise).
   * The master code is never affected. Open to all: the member's limit no longer blocks anyone,
   * since people could sign up without their link.
   */
  static async assertCanRegisterThrough(inviterId: string): Promise<void> {
    const mode = await this.getMode();
    if (mode === 'closed') throw new UserError(REGISTRATIONS_CLOSED_MESSAGE);
    if (mode === 'open') return;
    const quota = await this.getQuota(inviterId);
    if (!quota.unlimited && quota.used >= quota.limit) {
      throw new UserError(
        `Ce membre a déjà fait entrer ${quota.limit} personnes ces ${quota.windowDays} derniers jours. Réessayez plus tard.`,
      );
    }
  }

  static async resetQuota(userId: string): Promise<boolean> {
    const updated = await db
      .update(schema.users)
      .set({ inviteQuotaResetAt: new Date() })
      .where(eq(schema.users.id, userId))
      .returning({ id: schema.users.id });
    return updated.length > 0;
  }
}
