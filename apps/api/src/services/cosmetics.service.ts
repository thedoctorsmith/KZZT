import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import {
  normalizeCosmetics,
  skinWinsMissing,
  wornSkins,
  type MyCosmetics,
  type ProfileCosmetics,
} from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { emitToContacts, getContactIds } from '../socket/index.js';
import { UserError } from '../config/publicError.js';

/** Skin not unlocked yet. */
export class CosmeticsService {
  private static async winsOf(userId: string): Promise<number> {
    const bot = await db.query.arenaBots.findFirst({
      where: eq(schema.arenaBots.userId, userId),
      columns: { skinWins: true },
    });
    return bot?.skinWins ?? 0;
  }

  static async getMine(userId: string): Promise<MyCosmetics> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { cosmetics: true },
    });
    return { cosmetics: normalizeCosmetics(user?.cosmetics), wins: await this.winsOf(userId) };
  }

  static async save(userId: string, input: ProfileCosmetics): Promise<MyCosmetics> {
    const wins = await this.winsOf(userId);
    for (const item of wornSkins(input)) {
      const missing = skinWinsMissing(item, wins);
      if (missing > 0)
        throw new UserError(
          `${item.name} : encore ${missing} victoire${missing > 1 ? 's' : ''} d’arène.`,
        );
    }
    const cosmetics = normalizeCosmetics(input);
    await db.update(schema.users).set({ cosmetics }).where(eq(schema.users.id, userId));
    await emitToContacts(userId, 'user:cosmetics', { userId, cosmetics });
    return { cosmetics, wins };
  }

  /** Equipped skins among userIds, limited to the requester's contacts (and themselves). */
  static async lookup(
    viewerId: string,
    userIds: string[],
  ): Promise<Record<string, ProfileCosmetics>> {
    const contacts = new Set(await getContactIds(viewerId));
    const ids = userIds.filter((id) => contacts.has(id));
    if (ids.length === 0) return {};
    const rows = await db
      .select({ id: schema.users.id, cosmetics: schema.users.cosmetics })
      .from(schema.users)
      .where(and(inArray(schema.users.id, ids), isNotNull(schema.users.cosmetics)));
    const found: Record<string, ProfileCosmetics> = {};
    for (const row of rows) {
      const cosmetics = normalizeCosmetics(row.cosmetics);
      if (cosmetics) found[row.id] = cosmetics;
    }
    return found;
  }
}
