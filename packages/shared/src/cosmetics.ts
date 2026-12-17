import { z } from 'zod';

// Profile skins. Purely cosmetic. Ids are stored in the database: never rename them.
// `wins`: arena wins needed to unlock (absent = free).

/** Main color and light color of a skin. */
export const SKIN_COLORS = {
  green: ['#00f59b', '#b6ffe2'],
  cyan: ['#00e5ff', '#c8f9ff'],
  violet: ['#d946ef', '#f7c9ff'],
  red: ['#ff1a53', '#ffb3c5'],
  gold: ['#fbbf24', '#fff0c2'],
  orange: ['#ff7a1a', '#ffd9a8'],
  white: ['#dbe4f5', '#ffffff'],
  ice: ['#8fc4ff', '#f1f8ff'],
} as const satisfies Record<string, readonly [string, string]>;
export type SkinColor = keyof typeof SKIN_COLORS;
export const SKIN_COLOR_IDS = Object.keys(SKIN_COLORS) as SkinColor[];
export const SKIN_COLOR_LABELS: Record<SkinColor, string> = {
  green: 'Vert',
  cyan: 'Cyan',
  violet: 'Violet',
  red: 'Rouge',
  gold: 'Or',
  orange: 'Orange',
  white: 'Blanc',
  ice: 'Glace',
};

export interface SkinItem {
  name: string;
  /** Original color, when the player picks none */
  color: SkinColor;
  wins?: number;
}

export const AVATAR_FRAMES = {
  circuit: { name: 'Circuit', color: 'green' },
  visor: { name: 'Visée', color: 'cyan' },
  frost: { name: 'Givre', color: 'white' },
  spectrum: { name: 'Spectre', color: 'gold' },
  orbit: { name: 'Orbite', color: 'cyan' },
  gear: { name: 'Engrenage', color: 'orange' },
  pixels: { name: 'Pixels', color: 'violet' },
  sonar: { name: 'Sonar', color: 'green' },
  hazard: { name: 'Danger', color: 'gold' },
  thorns: { name: 'Ronces', color: 'red', wins: 5 },
  kzzt: { name: 'Glitch', color: 'red', wins: 15 },
  plasma: { name: 'Plasma', color: 'violet', wins: 30 },
  lightning: { name: 'Foudre', color: 'cyan', wins: 30 },
  eclipse: { name: 'Éclipse', color: 'gold', wins: 50 },
} as const satisfies Record<string, SkinItem>;
export type AvatarFrameId = keyof typeof AVATAR_FRAMES;
export const AVATAR_FRAME_IDS = Object.keys(AVATAR_FRAMES) as AvatarFrameId[];

/** Scenes: a single choice, shown both on rows (friends, hub members) and at the top of the profile card. */
export const PROFILE_PLATES = {
  code: { name: 'Pluie de code', color: 'green' },
  radar: { name: 'Radar', color: 'green' },
  relief: { name: 'Relief', color: 'violet' },
  constellation: { name: 'Constellation', color: 'ice' },
  horizon: { name: 'Horizon', color: 'violet' },
  traces: { name: 'Pistes', color: 'green' },
  equalizer: { name: 'Égaliseur', color: 'gold' },
  hive: { name: 'Ruche', color: 'orange' },
  blizzard: { name: 'Blizzard', color: 'ice' },
  embers: { name: 'Braises', color: 'orange', wins: 5 },
  storm: { name: 'Orage', color: 'ice', wins: 15 },
  nebula: { name: 'Nébuleuse', color: 'violet', wins: 50 },
} as const satisfies Record<string, SkinItem>;
export type ProfilePlateId = keyof typeof PROFILE_PLATES;
export const PROFILE_PLATE_IDS = Object.keys(PROFILE_PLATES) as ProfilePlateId[];

export interface ProfileCosmetics {
  frame: AvatarFrameId | null;
  /** Colors: null = the skin's original one */
  frameColor: SkinColor | null;
  plate: ProfilePlateId | null;
  plateColor: SkinColor | null;
}

const frameSchema = z.enum(AVATAR_FRAME_IDS as [AvatarFrameId, ...AvatarFrameId[]]).nullable();
const plateSchema = z.enum(PROFILE_PLATE_IDS as [ProfilePlateId, ...ProfilePlateId[]]).nullable();
const colorSchema = z.enum(SKIN_COLOR_IDS as [SkinColor, ...SkinColor[]]).nullable();

export const ProfileCosmeticsSchema = z.object({
  frame: frameSchema,
  frameColor: colorSchema,
  plate: plateSchema,
  plateColor: colorSchema,
});
// In the database: a skin missing from or removed from the catalog does not wipe the others
const StoredCosmeticsSchema = z.object({
  frame: frameSchema.catch(null),
  frameColor: colorSchema.catch(null),
  plate: plateSchema.catch(null),
  plateColor: colorSchema.catch(null),
});

/** Skins read from the database: null if nothing is equipped. */
export function normalizeCosmetics(raw: unknown): ProfileCosmetics | null {
  const parsed = StoredCosmeticsSchema.safeParse(raw);
  return parsed.success && (parsed.data.frame || parsed.data.plate) ? parsed.data : null;
}

/** Equipped skins, with their unlock conditions. */
export function wornSkins({ frame, plate }: ProfileCosmetics): SkinItem[] {
  const items: SkinItem[] = [];
  if (frame) items.push(AVATAR_FRAMES[frame]);
  if (plate) items.push(PROFILE_PLATES[plate]);
  return items;
}

/** Wins still needed to equip a skin (0 = unlocked). */
export function skinWinsMissing(item: SkinItem, wins: number): number {
  return Math.max(0, (item.wins ?? 0) - wins);
}

/** Wins counted per day against the same opponent to unlock skins. */
export const SKIN_WINS_PER_OPPONENT_PER_DAY = 3;

export interface MyCosmetics {
  cosmetics: ProfileCosmetics | null;
  /** Arena wins that count toward unlocks */
  wins: number;
}

export const COSMETICS_LOOKUP_MAX = 200;
