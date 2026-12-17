import { asc, eq } from 'drizzle-orm';
import {
  KeyboardSynthParamsSchema,
  type KeyboardSoundProfile,
  type KeyboardSynthParamsInput,
} from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { UserError } from '../config/publicError.js';

const OWNER_KEY = 'platform_owner_id';
const MAX_PROFILES = 50;
// Names of the app's built-in sounds: a created profile cannot reuse them
const BUILTIN_NAMES = ['mécanique doux', 'crème du soir', 'machine du bureau', 'classique'];

/**
 * Platform owner: the only account allowed to create typing sounds.
 * Saved once in the network settings; otherwise, the oldest admin account.
 * An administrator appointed later therefore does not inherit it.
 */
export class PlatformOwnerService {
  static async getOwnerId(): Promise<string | null> {
    const row = await db.query.platformSettings.findFirst({
      where: eq(schema.platformSettings.key, OWNER_KEY),
    });
    if (row && typeof row.value === 'string') return row.value;
    const [oldest] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.isAdmin, true))
      .orderBy(asc(schema.users.createdAt))
      .limit(1);
    if (!oldest) return null;
    await db
      .insert(schema.platformSettings)
      .values({ key: OWNER_KEY, value: oldest.id, updatedBy: oldest.id })
      .onConflictDoNothing();
    // On a concurrent write, the saved value wins
    const saved = await db.query.platformSettings.findFirst({
      where: eq(schema.platformSettings.key, OWNER_KEY),
    });
    return typeof saved?.value === 'string' ? saved.value : oldest.id;
  }

  static async isOwner(userId: string): Promise<boolean> {
    const ownerId = await this.getOwnerId();
    if (ownerId !== userId) return false;
    // The owner must still be an administrator (suspended or demoted account: no more access)
    const u = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { isAdmin: true },
    });
    return Boolean(u?.isAdmin);
  }
}

const toProfile = (
  r: typeof schema.keyboardSoundProfiles.$inferSelect,
): KeyboardSoundProfile | null => {
  const params = KeyboardSynthParamsSchema.safeParse(r.params);
  if (!params.success) return null; // unreadable settings: profile skipped rather than breaking the list
  return { id: r.id, name: r.name, params: params.data, updatedAt: r.updatedAt.toISOString() };
};

export class KeyboardSoundService {
  static async list(): Promise<KeyboardSoundProfile[]> {
    const rows = await db
      .select()
      .from(schema.keyboardSoundProfiles)
      .orderBy(asc(schema.keyboardSoundProfiles.createdAt));
    return rows.map(toProfile).filter((p): p is KeyboardSoundProfile => p !== null);
  }

  private static async assertNameFree(name: string, exceptId?: string) {
    const lower = name.trim().toLocaleLowerCase('fr');
    if (BUILTIN_NAMES.includes(lower))
      throw new UserError('Ce nom est déjà celui d’un son intégré à KZZT.');
    const all = await db
      .select({ id: schema.keyboardSoundProfiles.id, name: schema.keyboardSoundProfiles.name })
      .from(schema.keyboardSoundProfiles);
    if (all.some((p) => p.id !== exceptId && p.name.trim().toLocaleLowerCase('fr') === lower)) {
      throw new UserError('Un son porte déjà ce nom.');
    }
  }

  static async create(
    actorId: string,
    name: string,
    params: KeyboardSynthParamsInput,
  ): Promise<KeyboardSoundProfile> {
    const count = (
      await db.select({ id: schema.keyboardSoundProfiles.id }).from(schema.keyboardSoundProfiles)
    ).length;
    if (count >= MAX_PROFILES)
      throw new UserError(
        `${MAX_PROFILES} sons au maximum : supprimez-en un avant d’en créer un autre.`,
      );
    await this.assertNameFree(name);
    const [row] = await db
      .insert(schema.keyboardSoundProfiles)
      .values({ name: name.trim(), params, createdBy: actorId })
      .returning();
    return toProfile(row!)!;
  }

  static async update(
    id: string,
    name: string,
    params: KeyboardSynthParamsInput,
  ): Promise<KeyboardSoundProfile> {
    await this.assertNameFree(name, id);
    const [row] = await db
      .update(schema.keyboardSoundProfiles)
      .set({ name: name.trim(), params, updatedAt: new Date() })
      .where(eq(schema.keyboardSoundProfiles.id, id))
      .returning();
    if (!row) throw new UserError('Ce son n’existe plus.', 404);
    return toProfile(row)!;
  }

  static async remove(id: string): Promise<void> {
    const rows = await db
      .delete(schema.keyboardSoundProfiles)
      .where(eq(schema.keyboardSoundProfiles.id, id))
      .returning({ id: schema.keyboardSoundProfiles.id });
    if (!rows.length) throw new UserError('Ce son n’existe plus.', 404);
  }

  static async label(id: string): Promise<string | null> {
    const r = await db.query.keyboardSoundProfiles.findFirst({
      where: eq(schema.keyboardSoundProfiles.id, id),
      columns: { name: true },
    });
    return r?.name ?? null;
  }
}
