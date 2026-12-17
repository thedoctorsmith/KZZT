import { and, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import type { SteamNowPlaying } from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { getPlayerSummaries, isSteamEnabled, SteamService } from '../services/steam.service.js';
import { emitToContacts, getOnlineUserIds } from './index.js';

/**
 * "In game": every minute, one Steam request per batch of 100 connected players who linked
 * their account and agreed to show their game. Only changes are announced, to contacts.
 */

const POLL_MS = 60_000;
const DAILY_SYNC_MS = 24 * 60 * 60 * 1000;
const SYNCS_PER_TICK = 5;

const nowPlaying = new Map<string, SteamNowPlaying>(); // userId -> current game

export function getNowPlaying(userIds: string[]): Record<string, SteamNowPlaying> {
  const out: Record<string, SteamNowPlaying> = {};
  for (const id of userIds) {
    const game = nowPlaying.get(id);
    if (game) out[id] = game;
  }
  return out;
}

/** Removes the displayed game (unlink, sharing turned off, account deleted). */
export function clearNowPlaying(userId: string): void {
  if (nowPlaying.delete(userId))
    void emitToContacts(userId, 'steam:playing', { userId, game: null });
}

async function tick(): Promise<void> {
  const online = new Set(getOnlineUserIds());
  // Disconnected: forget their game silently (their presence already goes "offline")
  for (const id of nowPlaying.keys()) if (!online.has(id)) nowPlaying.delete(id);
  if (online.size === 0) return;

  const accounts = await db
    .select({
      userId: schema.steamAccounts.userId,
      steamId: schema.steamAccounts.steamId,
      sharePlaying: schema.steamAccounts.sharePlaying,
      gamesSyncedAt: schema.steamAccounts.gamesSyncedAt,
    })
    .from(schema.steamAccounts)
    .where(inArray(schema.steamAccounts.userId, [...online]));

  const watched = accounts.filter((a) => a.sharePlaying);
  const userBySteamId = new Map(watched.map((a) => [a.steamId, a.userId]));
  for (let i = 0; i < watched.length; i += 100) {
    const players = await getPlayerSummaries(watched.slice(i, i + 100).map((a) => a.steamId));
    // Read again after Steam answers: sharing turned off or account unlinked in the meantime
    const still = new Set(
      (
        await db
          .select({ steamId: schema.steamAccounts.steamId })
          .from(schema.steamAccounts)
          .where(
            and(
              inArray(
                schema.steamAccounts.steamId,
                watched.slice(i, i + 100).map((a) => a.steamId),
              ),
              eq(schema.steamAccounts.sharePlaying, true),
            ),
          )
      ).map((a) => a.steamId),
    );
    const seen = new Set<string>();
    for (const p of players) {
      const userId = userBySteamId.get(p.steamid);
      if (!userId || !still.has(p.steamid)) continue;
      seen.add(userId);
      const appId = Number(p.gameid);
      const name = typeof p.gameextrainfo === 'string' ? p.gameextrainfo.slice(0, 255) : '';
      const current = nowPlaying.get(userId);
      if (Number.isInteger(appId) && appId > 0 && name) {
        if (current?.appId === appId) continue;
        const game = { appId, name, since: new Date().toISOString() };
        nowPlaying.set(userId, game);
        void emitToContacts(userId, 'steam:playing', { userId, game });
      } else if (current) {
        clearNowPlaying(userId);
      }
    }
    // Profile missing from the answer: nothing shown
    for (const a of watched.slice(i, i + 100)) if (!seen.has(a.userId)) clearNowPlaying(a.userId);
  }

  // Library copied once a day for connected players, a few per minute
  const stale = await db
    .select({ userId: schema.steamAccounts.userId })
    .from(schema.steamAccounts)
    .where(
      and(
        inArray(schema.steamAccounts.userId, [...online]),
        eq(schema.steamAccounts.shareLibrary, true),
        or(
          isNull(schema.steamAccounts.gamesSyncedAt),
          lt(schema.steamAccounts.gamesSyncedAt, new Date(Date.now() - DAILY_SYNC_MS)),
        ),
      ),
    )
    .limit(SYNCS_PER_TICK);
  for (const { userId } of stale) await SteamService.syncGames(userId).catch(() => {});
}

export function startSteamPresence(): void {
  if (!isSteamEnabled()) return;
  let running = false;
  setInterval(() => {
    if (running) return; // a slow round (Steam down) does not pile up
    running = true;
    tick()
      .catch((err) => console.warn('Steam « en jeu » : tour ignoré :', err?.message ?? err))
      .finally(() => {
        running = false;
      });
  }, POLL_MS).unref();
}
