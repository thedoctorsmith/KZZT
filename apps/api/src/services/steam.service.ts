import { randomBytes } from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { SteamAccountInfo, SteamCommonGames, SteamMe } from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { env } from '../config/env.js';
import { proxiedImageUrl } from '../config/imageProxy.js';
import { UserError } from '../config/publicError.js';

/**
 * Steam linking: "Sign in through Steam" (OpenID 2.0), a copy of the library
 * and a server's games in common. The API key (STEAM_API_KEY) stays on the server.
 */

const STEAM_OPENID = 'https://steamcommunity.com/openid/login';
const STEAM_API = 'https://api.steampowered.com';
const LINK_TTL_MS = 10 * 60 * 1000;
const MAX_GAMES = 5000;

/** Sharing picked by the user, off until they ask for it. */
export interface SteamShares {
  shareLibrary: boolean;
  sharePlaying: boolean;
}

export const isSteamEnabled = () => Boolean(env.STEAM_API_KEY);

/** Public API address: same domain as the app in production, the API port in development. */
const apiPublicBase = () =>
  env.NODE_ENV === 'production' ? env.CLIENT_URL : `http://localhost:${env.PORT}`;
export const steamCallbackUrl = () => `${apiPublicBase()}/api/steam/callback`;

// shortcut: link tokens kept in memory (a single API process), move them to Redis if the API is replicated
const pendingLinks = new Map<string, { userId: string; expiresAt: number; shares: SteamShares }>();

async function steamApi<T>(path: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams({ key: env.STEAM_API_KEY!, ...params });
  const res = await fetch(`${STEAM_API}/${path}?${qs}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new UserError(`Steam ne répond pas (${res.status}). Réessaie plus tard.`, 502);
  return (await res.json()) as T;
}

export interface SteamPlayerSummary {
  steamid: string;
  personaname?: string;
  avatarfull?: string;
  gameid?: string;
  gameextrainfo?: string;
}

/** Steam profiles (at most 100 per call). */
export async function getPlayerSummaries(steamIds: string[]): Promise<SteamPlayerSummary[]> {
  if (steamIds.length === 0) return [];
  const body = await steamApi<{ response?: { players?: SteamPlayerSummary[] } }>(
    'ISteamUser/GetPlayerSummaries/v2/',
    {
      steamids: steamIds.slice(0, 100).join(','),
    },
  );
  return body.response?.players ?? [];
}

const httpsSteamImage = (url: unknown) =>
  typeof url === 'string' &&
  /^https:\/\/[a-z0-9.-]+\.(steamstatic\.com|akamaihd\.net|steampowered\.com)\//i.test(url)
    ? url
    : null;

export const steamIconUrl = (appId: number, hash: string | null) =>
  hash && /^[a-f0-9]{40}$/i.test(hash)
    ? proxiedImageUrl(
        `https://media.steampowered.com/steamcommunity/public/images/apps/${appId}/${hash}.jpg`,
      )
    : null;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const SteamService = {
  /** Starts a link: address of the Steam sign-in page, valid for 10 minutes. */
  startLink(userId: string, shares: SteamShares): string {
    const now = Date.now();
    // Only one link in progress per account: a Steam page opened earlier does not confirm old choices
    for (const [k, v] of pendingLinks)
      if (v.expiresAt < now || v.userId === userId) pendingLinks.delete(k);
    const state = randomBytes(24).toString('base64url');
    pendingLinks.set(state, { userId, expiresAt: now + LINK_TTL_MS, shares });
    const returnTo = `${steamCallbackUrl()}?state=${state}`;
    const params = new URLSearchParams({
      'openid.ns': 'http://specs.openid.net/auth/2.0',
      'openid.mode': 'checkid_setup',
      'openid.return_to': returnTo,
      'openid.realm': apiPublicBase(),
      'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
      'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
    });
    return `${STEAM_OPENID}?${params}`;
  },

  /**
   * Back from Steam: the link token identifies the KZZT account, then the OpenID answer is
   * checked again directly with Steam (otherwise anyone could make up a SteamID).
   * Returns the id of the linked KZZT account.
   */
  async completeLink(query: Record<string, string>): Promise<string> {
    const state = query.state ?? '';
    const pending = pendingLinks.get(state);
    pendingLinks.delete(state);
    if (!pending || pending.expiresAt < Date.now())
      throw new UserError('Lien expiré : relance la liaison depuis KZZT.');

    if (query['openid.mode'] !== 'id_res') throw new UserError('Connexion Steam annulée.');
    if (query['openid.op_endpoint'] !== STEAM_OPENID)
      throw new UserError('Réponse Steam invalide.');
    if (query['openid.return_to'] !== `${steamCallbackUrl()}?state=${state}`)
      throw new UserError('Réponse Steam invalide.');
    const claimed = query['openid.claimed_id'] ?? '';
    const match = /^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(claimed);
    const steamId = match?.[1];
    if (!steamId || query['openid.identity'] !== claimed)
      throw new UserError('Réponse Steam invalide.');

    // Steam checks the signature (check_authentication): only the openid.* fields
    const verify = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (k.startsWith('openid.')) verify.set(k, v);
    verify.set('openid.mode', 'check_authentication');
    const res = await fetch(STEAM_OPENID, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: verify,
      signal: AbortSignal.timeout(8000),
    });
    const text = res.ok ? await res.text() : '';
    if (!/^is_valid\s*:\s*true\s*$/m.test(text))
      throw new UserError('Steam n’a pas confirmé la connexion. Réessaie.');

    const taken = await db.query.steamAccounts.findFirst({
      where: eq(schema.steamAccounts.steamId, steamId),
    });
    if (taken && taken.userId !== pending.userId) {
      throw new UserError('Ce compte Steam est déjà lié à un autre compte KZZT.', 409);
    }

    const [profile] = await getPlayerSummaries([steamId]).catch(() => []);
    const values = {
      steamId,
      personaName: (profile?.personaname || 'Steam').slice(0, 64),
      avatarUrl: httpsSteamImage(profile?.avatarfull),
      ...pending.shares,
    };
    await db
      .insert(schema.steamAccounts)
      .values({ userId: pending.userId, ...values })
      .onConflictDoUpdate({
        target: schema.steamAccounts.userId,
        set: { ...values, libraryStatus: 'pending', gamesSyncedAt: null, linkedAt: new Date() },
      });
    // Steam account changed, or sharing turned off: the old library must not remain
    if (taken?.userId !== pending.userId || !pending.shares.shareLibrary) {
      await db
        .delete(schema.userSteamGames)
        .where(eq(schema.userSteamGames.userId, pending.userId));
    }
    if (pending.shares.shareLibrary) await this.syncGames(pending.userId).catch(() => {});
    return pending.userId;
  },

  /** Copies the library from Steam again (replaces the old one). */
  async syncGames(userId: string): Promise<void> {
    const account = await db.query.steamAccounts.findFirst({
      where: eq(schema.steamAccounts.userId, userId),
    });
    if (!account) throw new UserError('Aucun compte Steam lié.', 404);
    if (!account.shareLibrary)
      throw new UserError('Active d’abord le partage de ta bibliothèque.', 409);
    // Nothing is saved if sharing was turned off, or the account changed, while Steam was answering
    const stillShared = async (tx: Tx) => {
      const [row] = await tx
        .select()
        .from(schema.steamAccounts)
        .where(eq(schema.steamAccounts.userId, userId))
        .for('update');
      return row?.shareLibrary === true && row.steamId === account.steamId;
    };
    const body = await steamApi<{
      response?: {
        game_count?: number;
        games?: {
          appid: number;
          name?: string;
          img_icon_url?: string;
          playtime_forever?: number;
        }[];
      };
    }>('IPlayerService/GetOwnedGames/v1/', {
      steamid: account.steamId,
      include_appinfo: '1',
      include_played_free_games: '1',
    });
    const games = body.response?.games;
    // Private profile or "game details": Steam answers without a game list
    if (!Array.isArray(games)) {
      await db.transaction(async (tx) => {
        if (!(await stillShared(tx))) return;
        await tx.delete(schema.userSteamGames).where(eq(schema.userSteamGames.userId, userId));
        await tx
          .update(schema.steamAccounts)
          .set({ libraryStatus: 'private', gamesSyncedAt: new Date() })
          .where(eq(schema.steamAccounts.userId, userId));
      });
      return;
    }
    const rows = games
      .filter(
        (g) => Number.isInteger(g.appid) && g.appid > 0 && typeof g.name === 'string' && g.name,
      )
      .slice(0, MAX_GAMES)
      .map((g) => ({
        userId,
        appId: g.appid,
        name: g.name!.slice(0, 255),
        iconHash:
          typeof g.img_icon_url === 'string' && /^[a-f0-9]{40}$/i.test(g.img_icon_url)
            ? g.img_icon_url
            : null,
        playtimeMinutes: Math.max(0, Math.floor(g.playtime_forever ?? 0)),
      }));
    await db.transaction(async (tx) => {
      if (!(await stillShared(tx))) return;
      await tx.delete(schema.userSteamGames).where(eq(schema.userSteamGames.userId, userId));
      for (let i = 0; i < rows.length; i += 500)
        await tx.insert(schema.userSteamGames).values(rows.slice(i, i + 500));
      await tx
        .update(schema.steamAccounts)
        .set({ libraryStatus: 'ok', gamesSyncedAt: new Date() })
        .where(eq(schema.steamAccounts.userId, userId));
    });
  },

  async getMe(userId: string): Promise<SteamMe> {
    if (!isSteamEnabled()) return { enabled: false, account: null };
    const account = await db.query.steamAccounts.findFirst({
      where: eq(schema.steamAccounts.userId, userId),
    });
    if (!account) return { enabled: true, account: null };
    const [games] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.userSteamGames)
      .where(eq(schema.userSteamGames.userId, userId));
    const info: SteamAccountInfo = {
      steamId: account.steamId,
      personaName: account.personaName,
      avatarUrl: account.avatarUrl && proxiedImageUrl(account.avatarUrl),
      shareLibrary: account.shareLibrary,
      sharePlaying: account.sharePlaying,
      libraryStatus: account.libraryStatus as SteamAccountInfo['libraryStatus'],
      gameCount: games?.count ?? 0,
      gamesSyncedAt: account.gamesSyncedAt?.toISOString() ?? null,
    };
    return { enabled: true, account: info };
  },

  async updateSettings(
    userId: string,
    settings: { shareLibrary?: boolean; sharePlaying?: boolean },
  ): Promise<void> {
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(schema.steamAccounts)
        // Library sharing turned off: the copy is erased
        .set(
          settings.shareLibrary === false
            ? { ...settings, libraryStatus: 'pending', gamesSyncedAt: null }
            : settings,
        )
        .where(eq(schema.steamAccounts.userId, userId))
        .returning({ userId: schema.steamAccounts.userId });
      if (updated.length === 0) throw new UserError('Aucun compte Steam lié.', 404);
      if (settings.shareLibrary === false)
        await tx.delete(schema.userSteamGames).where(eq(schema.userSteamGames.userId, userId));
    });
    if (settings.shareLibrary) await this.syncGames(userId).catch(() => {});
  },

  /** Unlinks the account and erases all Steam data. */
  async unlink(userId: string): Promise<void> {
    await db.transaction(async (tx) => {
      await tx.delete(schema.userSteamGames).where(eq(schema.userSteamGames.userId, userId));
      await tx.delete(schema.steamAccounts).where(eq(schema.steamAccounts.userId, userId));
    });
  },

  /** Games owned by at least 2 server members who share their library. */
  async getCommonGames(serverId: string, userId: string): Promise<SteamCommonGames> {
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, serverId),
        eq(schema.serverMembers.userId, userId),
      ),
    });
    if (!member) throw new UserError('Serveur introuvable.', 404);

    const sharing = await db.execute<{ count: number }>(sql`
      SELECT count(*)::int AS count FROM steam_accounts a
      JOIN server_members m ON m.user_id = a.user_id AND m.server_id = ${serverId}
      WHERE a.share_library AND a.library_status = 'ok'
    `);
    const rows = await db.execute<{
      app_id: number;
      name: string;
      icon_hash: string | null;
      owners: { userId: string; playtimeMinutes: number }[];
    }>(sql`
      SELECT g.app_id, max(g.name) AS name, max(g.icon_hash) AS icon_hash,
        json_agg(json_build_object('userId', g.user_id, 'playtimeMinutes', g.playtime_minutes) ORDER BY g.playtime_minutes DESC) AS owners
      FROM user_steam_games g
      JOIN steam_accounts a ON a.user_id = g.user_id AND a.share_library
      JOIN server_members m ON m.user_id = g.user_id AND m.server_id = ${serverId}
      GROUP BY g.app_id
      HAVING count(*) >= 2
      ORDER BY count(*) DESC, sum(g.playtime_minutes) DESC
      LIMIT 100
    `);
    return {
      sharingCount: (sharing as unknown as { count: number }[])[0]?.count ?? 0,
      games: (
        rows as unknown as {
          app_id: number;
          name: string;
          icon_hash: string | null;
          owners: { userId: string; playtimeMinutes: number }[];
        }[]
      ).map((r) => ({
        appId: r.app_id,
        name: r.name,
        iconUrl: steamIconUrl(r.app_id, r.icon_hash),
        owners: r.owners,
      })),
    };
  },
};
