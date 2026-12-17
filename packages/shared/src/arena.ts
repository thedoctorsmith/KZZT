/**
 * Bot arena: the combat engine.
 *
 * Fights are fully automatic and deterministic: same fighters + same seed = same fight.
 * The server computes it (no cheating possible) and the app replays the event log.
 *
 * Main rules:
 * - everyone acts in turn, more often when fast;
 * - an attack can be dodged (agility), land as a critical hit, or be absorbed by a shield;
 * - in a free-for-all, "Dos au mur" (back to the wall): a bot targeted by several opponents takes
 *   less damage, counters more often and, from 3 attackers on, recharges its special attacks faster;
 * - a bot usually prefers a target nobody is already attacking.
 *
 * All balancing values live in ARENA_TUNING (see scripts/arena-sim.ts).
 */

import { z } from 'zod';

export const ARENA_ENGINE_VERSION = 1;
export const ARENA_MIN_FIGHTERS = 2;
export const ARENA_MAX_FIGHTERS = 8;

// ─── Catalogue ─────────────────────────────────────────────────────────────

export interface ArenaStats {
  /** Health points */
  vitality: number;
  /** Damage */
  strength: number;
  /** Dodges and critical hits */
  agility: number;
  /** Action frequency */
  speed: number;
}

export const ARENA_SKILL_IDS = [
  'overclock',
  'emp',
  'virus',
  'firewall',
  'repair',
  'burst',
  'shockwave',
  'hack',
] as const;
export type ArenaSkillId = (typeof ARENA_SKILL_IDS)[number];

export const ARENA_PERK_IDS = [
  'armor',
  'counter',
  'precision',
  'siphon',
  'cooling',
  'berserk',
] as const;
export type ArenaPerkId = (typeof ARENA_PERK_IDS)[number];

export interface ArenaSkillDef {
  id: ArenaSkillId;
  name: string;
  description: string;
  /** Number of the bot's own actions before it can be used again */
  cooldown: number;
}

export const ARENA_SKILLS: Record<ArenaSkillId, ArenaSkillDef> = {
  overclock: {
    id: 'overclock',
    name: 'FRAPPE SURCHARGÉE',
    description: 'Un coup unique, 60 % plus puissant.',
    cooldown: 4,
  },
  emp: {
    id: 'emp',
    name: 'ONDE PARALYSANTE',
    description: 'Coup léger qui fait perdre son prochain tour à la cible.',
    cooldown: 5,
  },
  virus: {
    id: 'virus',
    name: 'POISON',
    description: 'Coup léger qui empoisonne la cible : dégâts pendant 3 tours.',
    cooldown: 5,
  },
  firewall: {
    id: 'firewall',
    name: 'BOUCLIER D’ÉNERGIE',
    description: 'Bouclier qui absorbe les prochains dégâts.',
    cooldown: 6,
  },
  repair: {
    id: 'repair',
    name: 'SOIN',
    description: 'Récupère un quart de ses points de vie.',
    cooldown: 6,
  },
  burst: {
    id: 'burst',
    name: 'TRIPLE FRAPPE',
    description: 'Trois coups rapides, chacun peut être esquivé.',
    cooldown: 4,
  },
  shockwave: {
    id: 'shockwave',
    name: 'ONDE DE CHOC',
    description: 'Frappe tous les adversaires à la fois, plus fort s’il n’en reste qu’un.',
    cooldown: 5,
  },
  hack: {
    id: 'hack',
    name: 'AFFAIBLISSEMENT',
    description: 'Coup qui fait frapper la cible moins fort pendant 3 tours.',
    cooldown: 5,
  },
};

export interface ArenaPerkDef {
  id: ArenaPerkId;
  name: string;
  description: string;
}

export const ARENA_PERKS: Record<ArenaPerkId, ArenaPerkDef> = {
  armor: { id: 'armor', name: 'ARMURE', description: 'Reçoit 7 % de dégâts en moins.' },
  counter: {
    id: 'counter',
    name: 'CONTRE-ATTAQUE',
    description: '15 % de chances de rendre le coup quand on est touché.',
  },
  precision: {
    id: 'precision',
    name: 'COUP CRITIQUE +',
    description: '+8 % de chances de porter un coup critique.',
  },
  siphon: {
    id: 'siphon',
    name: 'VOL DE VIE',
    description: 'Récupère 10 % des dégâts infligés en points de vie.',
  },
  cooling: {
    id: 'cooling',
    name: 'RECHARGE RAPIDE',
    description: 'L’attaque spéciale revient un tour plus tôt.',
  },
  berserk: { id: 'berserk', name: 'RAGE', description: '+25 % de dégâts sous 30 % de vie.' },
};

/** Balancing settings (starting values, tune them with the simulation). */
export const ARENA_TUNING = {
  baseHp: 40,
  hpPerVitality: 10,
  hpPerLevel: 3,
  baseDamage: 5,
  damagePerStrength: 1.4,
  damageSpread: 0.3,
  /** Dodge and crit depend on the agility gap between the two bots (stays fair at any level) */
  dodgeBase: 0.12,
  dodgePerAgilityGap: 0.035,
  dodgeMin: 0.03,
  dodgeMax: 0.5,
  critBase: 0.08,
  critPerAgilityGap: 0.025,
  critMin: 0.02,
  critMax: 0.4,
  critMultiplier: 1.8,
  /** Delay between two actions = tempoBase / (tempoOffset + speed) */
  tempoBase: 1000,
  tempoOffset: 5,
  /** Chance of using an available special attack */
  skillUseChance: 0.6,
  /** Chance of keeping the same target from one turn to the next */
  keepTargetChance: 0.25,
  /** Target weight = 1 / (1 + penalty × attackers already on it) */
  crowdedTargetPenalty: 3.5,
  lowHpTargetBonus: 1.4,
  /** "Dos au mur", indexed by level (0 = targeted by 0 or 1, 1 = targeted by 2, 2 = targeted by 3 or more) */
  corneredDamageReduction: [0, 0.55, 0.7],
  corneredCounterChance: [0, 0.45, 0.6],
  /** Extra special-attack recharge per action */
  corneredExtraCooldownTick: [0, 1, 2],
  counterMultiplier: 0.6,
  perkCounterChance: 0.15,
  perkArmorReduction: 0.07,
  perkPrecisionCrit: 0.08,
  perkSiphonRatio: 0.1,
  perkBerserkThreshold: 0.3,
  perkBerserkBonus: 0.25,
  weakenMultiplier: 0.6,
  /** Safety net: past this, the win goes to the highest remaining health percentage */
  maxActions: 300,
  /** Replay duration per event (ms) */
  eventMs: 400,
} as const;

// ─── Fighters and event log ────────────────────────────────────────────────

export interface ArenaFighterSpec {
  id: string;
  name: string;
  level: number;
  stats: ArenaStats;
  skills: ArenaSkillId[];
  perks: ArenaPerkId[];
}

export interface ArenaFighterSnapshot {
  id: string;
  name: string;
  level: number;
  maxHp: number;
}

/** "Dos au mur" level: 0 = normal, 1 = targeted by 2, 2 = targeted by 3 or more. */
export type ArenaCorneredLevel = 0 | 1 | 2;

export type ArenaEvent =
  | { t: number; type: 'attack'; actor: string; target: string | null; skill?: ArenaSkillId }
  | {
      t: number;
      type: 'damage';
      actor: string;
      target: string;
      amount: number;
      /** Amount absorbed by a shield */
      absorbed: number;
      hp: number;
      crit?: boolean;
      counter?: boolean;
      /** Virus damage (not a direct hit) */
      dot?: boolean;
    }
  | { t: number; type: 'dodge'; actor: string; target: string }
  | { t: number; type: 'heal'; actor: string; amount: number; hp: number }
  | { t: number; type: 'shield'; actor: string; amount: number }
  | { t: number; type: 'stun'; actor: string; target: string }
  | { t: number; type: 'infect'; actor: string; target: string }
  | { t: number; type: 'weaken'; actor: string; target: string }
  /** The bot loses its turn (stunned) */
  | { t: number; type: 'skip'; actor: string }
  /** A perk triggers (VOL DE VIE, RAGE, CONTRE-ATTAQUE): display only, no effect on the fight */
  | { t: number; type: 'perk'; actor: string; perk: ArenaPerkId }
  | { t: number; type: 'cornered'; actor: string; level: ArenaCorneredLevel }
  | { t: number; type: 'ko'; actor: string; by: string | null }
  | { t: number; type: 'end'; winner: string | null; reason: 'ko' | 'timeout' };

export interface ArenaFightResult {
  version: number;
  seed: string;
  fighters: ArenaFighterSnapshot[];
  events: ArenaEvent[];
  winnerId: string | null;
  /** First to last (winner first, then reverse knockout order) */
  ranking: string[];
  durationMs: number;
}

// ─── Player bot (equal weapons) ────────────────────────────────────────────
//
// Everyone has the same power: 4 points in each stat + 6 free points,
// one special attack of their choice, and a random perk drawn each fight (1 of 2).
// What is kept (wins, fights) never makes a bot stronger.

export const ARENA_BASE_STAT = 4;
export const ARENA_FREE_POINTS = 6;
export const ARENA_STAT_MAX = ARENA_BASE_STAT + ARENA_FREE_POINTS;
export const ARENA_STAT_KEYS = [
  'vitality',
  'strength',
  'agility',
  'speed',
] as const satisfies readonly (keyof ArenaStats)[];
export const ARENA_STAT_LABELS: Record<keyof ArenaStats, string> = {
  vitality: 'VITALITÉ',
  strength: 'FORCE',
  agility: 'AGILITÉ',
  speed: 'VITESSE',
};
export const ARENA_BOT_NAME_MIN = 2;
export const ARENA_BOT_NAME_MAX = 16;

const statSchema = z.number().int().min(ARENA_BASE_STAT).max(ARENA_STAT_MAX);

// ─── Appearance (skins) ────────────────────────────────────────────────────
// Purely cosmetic: no effect on the fight. Ids are stored in the database, never
// rename them. `locked`: item is visible but cannot be unlocked yet (unlocking comes later).

export interface ArenaLookItem {
  id: string;
  name: string;
  locked?: true;
}

export const ARENA_LOOK_COLORS = {
  green: '#00f59b',
  blue: '#6aa8ff',
  pink: '#ff5c8a',
  yellow: '#ffc857',
  purple: '#b388ff',
  cyan: '#4dd0e1',
  orange: '#ff8a50',
  lime: '#c6ff00',
  red: '#ff4747',
  teal: '#1de9b6',
  white: '#e8ecf5',
} as const;
export type ArenaLookColor = keyof typeof ARENA_LOOK_COLORS;
export const ARENA_LOOK_COLOR_IDS = Object.keys(ARENA_LOOK_COLORS) as ArenaLookColor[];
/** Custom color picked in the color picker, as #rrggbb */
export type ArenaCustomColor = `#${string}`;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
/** Minimum brightness of a custom color: below it, the robot vanishes on the dark background. */
export const ARENA_CUSTOM_COLOR_MIN_LUMA = 0.3;
/** Perceived brightness (0 to 1) of a #rrggbb color. */
export function arenaColorLuma(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
function isUsableCustomColor(value: string): boolean {
  return HEX_COLOR.test(value) && arenaColorLuma(value) >= ARENA_CUSTOM_COLOR_MIN_LUMA;
}

export const ARENA_LOOK_ITEMS = {
  head: [
    { id: 'none', name: 'Aucun' },
    { id: 'cap', name: 'Casquette' },
    { id: 'headphones', name: 'Casque audio' },
    { id: 'horns', name: 'Cornes' },
    { id: 'cat-ears', name: 'Oreilles de chat' },
    { id: 'propeller', name: 'Casquette à hélice' },
    { id: 'beanie', name: 'Bonnet' },
    { id: 'bow', name: 'Nœud' },
    { id: 'bunny-ears', name: 'Oreilles de lapin' },
    { id: 'top-hat', name: 'Haut-de-forme', locked: true },
    { id: 'samurai', name: 'Casque samouraï', locked: true },
  ],
  face: [
    { id: 'none', name: 'Aucun' },
    { id: 'visor', name: 'Visière' },
    { id: 'round-glasses', name: 'Lunettes rondes' },
    { id: 'ninja', name: 'Bandeau ninja' },
    { id: 'mustache', name: 'Moustache' },
    { id: 'eyepatch', name: 'Cache-œil' },
    { id: 'bandit', name: 'Masque de bandit' },
    { id: 'blush', name: 'Joues roses' },
    { id: 'monocle', name: 'Monocle', locked: true },
    { id: 'shades', name: 'Lunettes noires', locked: true },
  ],
  legs: [
    { id: 'none', name: 'Socle' },
    { id: 'legs', name: 'Jambes' },
    { id: 'tracks', name: 'Chenilles' },
    { id: 'wheel', name: 'Roue' },
    { id: 'boots', name: 'Bottes' },
    { id: 'hover', name: 'Coussin d’air' },
    { id: 'skates', name: 'Patins' },
    { id: 'spring', name: 'Ressort', locked: true },
    { id: 'jets', name: 'Réacteurs', locked: true },
  ],
  aura: [
    { id: 'none', name: 'Aucune' },
    { id: 'halo', name: 'Auréole' },
    { id: 'sparkles', name: 'Étincelles' },
    { id: 'bubbles', name: 'Bulles' },
    { id: 'notes', name: 'Notes de musique' },
    { id: 'hearts', name: 'Cœurs' },
    { id: 'binary', name: 'Code binaire' },
    { id: 'orbit', name: 'Anneau orbital', locked: true },
    { id: 'flames', name: 'Flammes', locked: true },
  ],
  pet: [
    { id: 'none', name: 'Aucun' },
    { id: 'drone', name: 'Mini-drone' },
    { id: 'satellite', name: 'Satellite' },
    { id: 'orb', name: 'Orbe' },
    { id: 'bird', name: 'Oiseau-robot' },
    { id: 'ghost', name: 'Fantôme' },
    { id: 'ufo', name: 'Mini-ovni' },
    { id: 'cat-bot', name: 'Chat-robot', locked: true },
    { id: 'mini-bot', name: 'Petit robot volant', locked: true },
  ],
} as const satisfies Record<string, readonly ArenaLookItem[]>;

export type ArenaLookSlot = keyof typeof ARENA_LOOK_ITEMS;
export const ARENA_LOOK_SLOTS = [
  'head',
  'face',
  'legs',
  'aura',
  'pet',
] as const satisfies readonly ArenaLookSlot[];
export const ARENA_LOOK_SLOT_LABELS: Record<ArenaLookSlot, string> = {
  head: 'Tête',
  face: 'Visage',
  legs: 'Bas',
  aura: 'Aura',
  pet: 'Compagnon',
};

export type ArenaLook = {
  /** Palette color or custom color; null: color derived from the bot name (bots from before skins) */
  color: ArenaLookColor | ArenaCustomColor | null;
} & { [S in ArenaLookSlot]: (typeof ARENA_LOOK_ITEMS)[S][number]['id'] };

export const ARENA_DEFAULT_LOOK: ArenaLook = {
  color: null,
  head: 'none',
  face: 'none',
  legs: 'none',
  aura: 'none',
  pet: 'none',
};

/** Item in a slot: must exist and be unlocked. */
const lookItemSchema = (slot: ArenaLookSlot) => {
  const items: readonly ArenaLookItem[] = ARENA_LOOK_ITEMS[slot];
  const label = ARENA_LOOK_SLOT_LABELS[slot];
  return z
    .string()
    .refine((id) => items.some((i) => i.id === id), `${label} : objet inconnu.`)
    .refine(
      (id) => !items.find((i) => i.id === id)?.locked,
      `${label} : cet objet n'est pas encore débloqué.`,
    )
    .default('none');
};

export const ArenaLookSchema = z.object({
  color: z
    .string()
    .refine((c) => c in ARENA_LOOK_COLORS || HEX_COLOR.test(c), 'Couleur invalide.')
    .refine(
      (c) => c in ARENA_LOOK_COLORS || !HEX_COLOR.test(c) || isUsableCustomColor(c),
      'Couleur trop sombre : le robot ne se verrait plus.',
    )
    .nullable()
    .default(null),
  head: lookItemSchema('head'),
  face: lookItemSchema('face'),
  legs: lookItemSchema('legs'),
  aura: lookItemSchema('aura'),
  pet: lookItemSchema('pet'),
}) as unknown as z.ZodType<ArenaLook, Partial<ArenaLook> | undefined>;

/** Appearance read from the database or an old challenge: unknown values fall back to the default. */
export function normalizeArenaLook(raw: unknown): ArenaLook {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const look: ArenaLook = { ...ARENA_DEFAULT_LOOK };
  if (
    typeof src.color === 'string' &&
    (src.color in ARENA_LOOK_COLORS || isUsableCustomColor(src.color))
  ) {
    look.color = src.color as ArenaLook['color'];
  }
  for (const slot of ARENA_LOOK_SLOTS) {
    const items: readonly ArenaLookItem[] = ARENA_LOOK_ITEMS[slot];
    if (items.some((i) => i.id === src[slot])) (look as Record<string, unknown>)[slot] = src[slot];
  }
  return look;
}

/** Creating or editing the bot (name, point allocation, special attack). */
export const ArenaBotInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(ARENA_BOT_NAME_MIN, `Le nom doit faire au moins ${ARENA_BOT_NAME_MIN} caractères.`)
      .max(ARENA_BOT_NAME_MAX, `Le nom fait au plus ${ARENA_BOT_NAME_MAX} caractères.`)
      .regex(
        /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u,
        'Lettres, chiffres, espaces, points, tirets et soulignés uniquement.',
      ),
    stats: z.object({
      vitality: statSchema,
      strength: statSchema,
      agility: statSchema,
      speed: statSchema,
    }),
    skill: z.enum(ARENA_SKILL_IDS),
    // Optional for old clients: default appearance
    look: ArenaLookSchema.default(ARENA_DEFAULT_LOOK),
  })
  .refine((b) => arenaPointsLeft(b.stats) === 0, {
    message: `Répartissez exactement ${ARENA_FREE_POINTS} points.`,
    path: ['stats'],
  });

export type ArenaBotInput = z.infer<typeof ArenaBotInputSchema>;

/** A player's saved bot. */
export interface ArenaBot extends ArenaBotInput {
  wins: number;
  fights: number;
}

/** Free points left to allocate (negative = too many points). */
export function arenaPointsLeft(stats: ArenaStats): number {
  const spent = ARENA_STAT_KEYS.reduce((sum, k) => sum + (stats[k] - ARENA_BASE_STAT), 0);
  return ARENA_FREE_POINTS - spent;
}

export const ARENA_DEFAULT_STATS: ArenaStats = { vitality: 6, strength: 6, agility: 5, speed: 5 };

/** Engine-ready fighter, built from a player's bot and the perk chosen for this fight. */
export function arenaFighterFromBot(
  userId: string,
  bot: Pick<ArenaBotInput, 'name' | 'stats' | 'skill'>,
  perk: ArenaPerkId | null,
): ArenaFighterSpec {
  return {
    id: userId,
    name: bot.name,
    level: 1,
    stats: { ...bot.stats },
    skills: [bot.skill],
    perks: perk ? [perk] : [],
  };
}

// ─── Deterministic randomness ──────────────────────────────────────────────

/** Seeded pseudo-random generator (mulberry32 over a hash of the seed). */
export function createArenaRng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(rng: () => number, items: T[], weight: (item: T) => number): T | null {
  const weights = items.map(weight);
  const total = weights.reduce((s, w) => s + w, 0);
  if (items.length === 0 || total <= 0) return null;
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]!;
    if (r < 0) return items[i]!;
  }
  return items[items.length - 1]!;
}

// ─── Derived values ────────────────────────────────────────────────────────

export function arenaMaxHp(spec: Pick<ArenaFighterSpec, 'level' | 'stats'>): number {
  const T = ARENA_TUNING;
  return Math.round(
    T.baseHp + spec.stats.vitality * T.hpPerVitality + (Math.max(1, spec.level) - 1) * T.hpPerLevel,
  );
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const clampStat = (n: number) =>
  Number.isFinite(n) ? Math.min(99, Math.max(0, Math.floor(n))) : 0;

function normalizeSpec(spec: ArenaFighterSpec): ArenaFighterSpec {
  return {
    id: spec.id,
    name: spec.name,
    level: Math.min(99, Math.max(1, Math.floor(spec.level) || 1)),
    stats: {
      vitality: clampStat(spec.stats.vitality),
      strength: clampStat(spec.stats.strength),
      agility: clampStat(spec.stats.agility),
      speed: clampStat(spec.stats.speed),
    },
    skills: [...new Set(spec.skills.filter((s) => s in ARENA_SKILLS))],
    perks: [...new Set(spec.perks.filter((p) => p in ARENA_PERKS))],
  };
}

// ─── Combat ────────────────────────────────────────────────────────────────

interface Live {
  spec: ArenaFighterSpec;
  maxHp: number;
  hp: number;
  shield: number;
  nextAt: number;
  cooldowns: Map<ArenaSkillId, number>;
  target: Live | null;
  stunned: boolean;
  weakenedFor: number;
  poison: { perTick: number; ticks: number; from: Live } | null;
  cornered: ArenaCorneredLevel;
  alive: boolean;
  /** RAGE already announced */
  raging: boolean;
}

type StrikeOutcome = 'dodge' | 'hit' | 'ko';
/** An event without its timestamp (added when emitted). */
type EventInput = ArenaEvent extends infer E
  ? E extends ArenaEvent
    ? Omit<E, 't'>
    : never
  : never;

/**
 * Computes a fight between 2 and 8 bots, every bot for itself (duel with 2, free-for-all above).
 * Throws if the fighters are invalid.
 */
export function runArenaFight(specs: ArenaFighterSpec[], seed: string): ArenaFightResult {
  if (specs.length < ARENA_MIN_FIGHTERS || specs.length > ARENA_MAX_FIGHTERS) {
    throw new Error(`Un combat se joue entre ${ARENA_MIN_FIGHTERS} et ${ARENA_MAX_FIGHTERS} bots.`);
  }
  if (new Set(specs.map((s) => s.id)).size !== specs.length) {
    throw new Error('Chaque bot ne peut combattre qu’une fois.');
  }

  const T = ARENA_TUNING;
  const rng = createArenaRng(seed);
  const rand = (min: number, max: number) => min + rng() * (max - min);
  const events: ArenaEvent[] = [];
  let clock = 0;
  const emit = (e: EventInput) => {
    events.push({ ...e, t: clock } as ArenaEvent);
    clock += T.eventMs;
  };

  const interval = (f: Live) => T.tempoBase / (T.tempoOffset + f.spec.stats.speed);
  const fighters: Live[] = specs.map((raw) => {
    const spec = normalizeSpec(raw);
    const maxHp = arenaMaxHp(spec);
    return {
      spec,
      maxHp,
      hp: maxHp,
      shield: 0,
      nextAt: 0,
      cooldowns: new Map(),
      target: null,
      stunned: false,
      weakenedFor: 0,
      poison: null,
      cornered: 0,
      alive: true,
      raging: false,
    };
  });
  // Random offset on the first turn: nobody always goes first
  for (const f of fighters) f.nextAt = interval(f) * rand(0.2, 1);

  const koOrder: Live[] = [];
  const has = (f: Live, perk: ArenaPerkId) => f.spec.perks.includes(perk);
  const aliveEnemies = (f: Live) => fighters.filter((o) => o !== f && o.alive);
  const attackersOf = (f: Live, except?: Live) =>
    fighters.filter((o) => o.alive && o !== f && o !== except && o.target === f).length;

  /** Recomputes "Dos au mur" for everyone (free-for-all only). */
  const refreshCornered = () => {
    if (fighters.length < 3) return;
    for (const f of fighters) {
      if (!f.alive) continue;
      const n = attackersOf(f);
      const level: ArenaCorneredLevel = n >= 3 ? 2 : n === 2 ? 1 : 0;
      if (level !== f.cornered) {
        f.cornered = level;
        emit({ type: 'cornered', actor: f.spec.id, level });
      }
    }
  };

  const knockOut = (f: Live, by: Live | null) => {
    f.alive = false;
    f.hp = 0;
    f.target = null;
    f.poison = null;
    koOrder.push(f);
    emit({ type: 'ko', actor: f.spec.id, by: by?.spec.id ?? null });
    for (const o of fighters) if (o.target === f) o.target = null;
    refreshCornered();
  };

  /** Applies already computed damage (shield, knockout). */
  const applyDamage = (
    att: Live,
    def: Live,
    raw: number,
    flags: { crit?: boolean; counter?: boolean; dot?: boolean },
  ): boolean => {
    let amount = Math.max(1, Math.round(raw));
    let absorbed = 0;
    if (def.shield > 0) {
      absorbed = Math.min(def.shield, amount);
      def.shield -= absorbed;
      amount -= absorbed;
    }
    def.hp = Math.max(0, def.hp - amount);
    emit({
      type: 'damage',
      actor: att.spec.id,
      target: def.spec.id,
      amount,
      absorbed,
      hp: def.hp,
      ...(flags.crit ? { crit: true } : {}),
      ...(flags.counter ? { counter: true } : {}),
      ...(flags.dot ? { dot: true } : {}),
    });
    if (amount > 0 && has(att, 'siphon') && att.alive && !flags.dot) {
      const heal = Math.min(att.maxHp - att.hp, Math.round(amount * T.perkSiphonRatio));
      if (heal > 0) {
        emit({ type: 'perk', actor: att.spec.id, perk: 'siphon' });
        att.hp += heal;
        emit({ type: 'heal', actor: att.spec.id, amount: heal, hp: att.hp });
      }
    }
    if (def.hp <= 0) {
      knockOut(def, att);
      return true;
    }
    return false;
  };

  /** A direct hit: dodge, crit, reductions, then a possible counter. */
  const strike = (
    att: Live,
    def: Live,
    mult: number,
    opts: { noCounter?: boolean; counter?: boolean } = {},
  ): StrikeOutcome => {
    if (!att.alive || !def.alive) return 'dodge';
    const gap = def.spec.stats.agility - att.spec.stats.agility;
    const dodge = clamp(T.dodgeBase + gap * T.dodgePerAgilityGap, T.dodgeMin, T.dodgeMax);
    if (rng() < dodge) {
      emit({ type: 'dodge', actor: att.spec.id, target: def.spec.id });
      return 'dodge';
    }
    let dmg =
      (T.baseDamage + att.spec.stats.strength * T.damagePerStrength) *
      rand(1 - T.damageSpread, 1 + T.damageSpread) *
      mult;
    const critChance =
      clamp(T.critBase - gap * T.critPerAgilityGap, T.critMin, T.critMax) +
      (has(att, 'precision') ? T.perkPrecisionCrit : 0);
    const crit = rng() < critChance;
    if (crit) dmg *= T.critMultiplier;
    if (att.weakenedFor > 0) dmg *= T.weakenMultiplier;
    if (has(att, 'berserk') && att.hp < att.maxHp * T.perkBerserkThreshold) {
      dmg *= 1 + T.perkBerserkBonus;
      if (!att.raging) {
        att.raging = true;
        emit({ type: 'perk', actor: att.spec.id, perk: 'berserk' });
      }
    }
    if (has(def, 'armor')) dmg *= 1 - T.perkArmorReduction;
    dmg *= 1 - T.corneredDamageReduction[def.cornered];

    const ko = applyDamage(att, def, dmg, { crit, counter: opts.counter });
    if (ko) return 'ko';

    if (!opts.noCounter && !opts.counter && att.alive) {
      const chance =
        T.corneredCounterChance[def.cornered] + (has(def, 'counter') ? T.perkCounterChance : 0);
      if (chance > 0 && rng() < chance) {
        // Counter caused by the RÉFLEXES perk (not only by "Dos au mur")
        if (has(def, 'counter') && def.cornered === 0)
          emit({ type: 'perk', actor: def.spec.id, perk: 'counter' });
        strike(def, att, T.counterMultiplier, { counter: true });
      }
    }
    return 'hit';
  };

  const chooseTarget = (f: Live): Live | null => {
    const enemies = aliveEnemies(f);
    if (f.target?.alive && rng() < T.keepTargetChance) return f.target;
    return pickWeighted(rng, enemies, (e) => {
      let w = 1 / (1 + T.crowdedTargetPenalty * attackersOf(e, f));
      if (e.hp < e.maxHp * 0.35) w *= T.lowHpTargetBonus;
      return w;
    });
  };

  const skillUsable = (f: Live, id: ArenaSkillId): boolean => {
    if ((f.cooldowns.get(id) ?? 0) > 0) return false;
    if (id === 'repair') return f.hp < f.maxHp * 0.6;
    if (id === 'firewall') return f.shield === 0 && f.hp < f.maxHp * 0.85;
    return true;
  };

  const useSkill = (f: Live, id: ArenaSkillId, target: Live) => {
    const def = ARENA_SKILLS[id];
    f.cooldowns.set(id, Math.max(1, def.cooldown - (has(f, 'cooling') ? 1 : 0)));
    const self = f.spec;
    switch (id) {
      case 'overclock':
        emit({ type: 'attack', actor: self.id, target: target.spec.id, skill: id });
        strike(f, target, 1.6);
        break;
      case 'emp':
        emit({ type: 'attack', actor: self.id, target: target.spec.id, skill: id });
        if (strike(f, target, 0.8) === 'hit' && target.alive) {
          target.stunned = true;
          emit({ type: 'stun', actor: self.id, target: target.spec.id });
        }
        break;
      case 'virus':
        emit({ type: 'attack', actor: self.id, target: target.spec.id, skill: id });
        if (strike(f, target, 0.6) === 'hit' && target.alive) {
          target.poison = { perTick: Math.round(1 + self.stats.strength * 0.5), ticks: 3, from: f };
          emit({ type: 'infect', actor: self.id, target: target.spec.id });
        }
        break;
      case 'hack':
        emit({ type: 'attack', actor: self.id, target: target.spec.id, skill: id });
        if (strike(f, target, 0.8) === 'hit' && target.alive) {
          target.weakenedFor = 3;
          emit({ type: 'weaken', actor: self.id, target: target.spec.id });
        }
        break;
      case 'burst':
        emit({ type: 'attack', actor: self.id, target: target.spec.id, skill: id });
        for (let i = 0; i < 3 && target.alive && f.alive; i++)
          strike(f, target, 0.55, { noCounter: i < 2 });
        break;
      case 'shockwave': {
        emit({ type: 'attack', actor: self.id, target: null, skill: id });
        const enemies = aliveEnemies(f);
        for (const e of enemies)
          strike(f, e, enemies.length === 1 ? 1.4 : 0.8, { noCounter: true });
        break;
      }
      case 'firewall': {
        const amount = Math.round(f.maxHp * 0.2 + self.level);
        f.shield = amount;
        emit({ type: 'shield', actor: self.id, amount });
        break;
      }
      case 'repair': {
        const amount = Math.min(f.maxHp - f.hp, Math.round(f.maxHp * 0.25));
        f.hp += amount;
        emit({ type: 'heal', actor: self.id, amount, hp: f.hp });
        break;
      }
    }
  };

  const act = (f: Live) => {
    // Virus: damage at the start of its turn
    if (f.poison) {
      const p = f.poison;
      p.ticks -= 1;
      if (p.ticks <= 0) f.poison = null;
      if (applyDamage(p.from, f, p.perTick, { dot: true })) return;
    }
    if (f.stunned) {
      f.stunned = false;
      emit({ type: 'skip', actor: f.spec.id });
      return;
    }

    const tick = 1 + T.corneredExtraCooldownTick[f.cornered];
    for (const [id, cd] of f.cooldowns) f.cooldowns.set(id, Math.max(0, cd - tick));

    const target = chooseTarget(f);
    if (!target) return;
    if (target !== f.target) {
      f.target = target;
      refreshCornered();
    }

    const ready = f.spec.skills.filter((id) => skillUsable(f, id));
    const skill =
      ready.length > 0 && rng() < T.skillUseChance
        ? ready[Math.floor(rng() * ready.length)]!
        : null;
    if (skill) useSkill(f, skill, target);
    else {
      emit({ type: 'attack', actor: f.spec.id, target: target.spec.id });
      strike(f, target, 1);
    }
    if (f.weakenedFor > 0) f.weakenedFor -= 1;
  };

  let actions = 0;
  let reason: 'ko' | 'timeout' = 'ko';
  while (fighters.filter((f) => f.alive).length > 1) {
    if (actions >= T.maxActions) {
      reason = 'timeout';
      break;
    }
    // Next to act: lowest "nextAt" (ties broken by entry order)
    let next: Live | null = null;
    for (const f of fighters) if (f.alive && (!next || f.nextAt < next.nextAt)) next = f;
    if (!next) break;
    act(next);
    next.nextAt += interval(next);
    actions++;
  }

  const survivors = fighters.filter((f) => f.alive).sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp);
  const winner = survivors[0] ?? null;
  emit({ type: 'end', winner: winner?.spec.id ?? null, reason });

  return {
    version: ARENA_ENGINE_VERSION,
    seed,
    fighters: fighters.map((f) => ({
      id: f.spec.id,
      name: f.spec.name,
      level: f.spec.level,
      maxHp: f.maxHp,
    })),
    events,
    winnerId: winner?.spec.id ?? null,
    ranking: [...survivors, ...koOrder.slice().reverse()].map((f) => f.spec.id),
    durationMs: clock + 1000,
  };
}

// ─── Tournoi ───────────────────────────────────────────────────────────────

export interface ArenaTournamentMatch {
  /** Two bots, or a single one when it goes straight to the next round */
  fighterIds: [string, string | null];
  winnerId: string;
  fight: ArenaFightResult | null;
}

export interface ArenaTournamentResult {
  version: number;
  seed: string;
  rounds: ArenaTournamentMatch[][];
  winnerId: string;
}

/**
 * Single-elimination tournament (4 bots or more): random bracket, with first-round byes
 * when the count is not a power of 2. Every duel starts at full health.
 */
export function runArenaTournament(specs: ArenaFighterSpec[], seed: string): ArenaTournamentResult {
  if (specs.length < 4 || specs.length > ARENA_MAX_FIGHTERS) {
    throw new Error(`Un tournoi se joue entre 4 et ${ARENA_MAX_FIGHTERS} bots.`);
  }
  const rng = createArenaRng(`${seed}:bracket`);
  const order = specs.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const byId = new Map(specs.map((s) => [s.id, s]));
  let size = 1;
  while (size < order.length) size *= 2;
  const byes = size - order.length;

  // Byes are spread out: a bye faces "nobody" in the first round
  let current: (string | null)[] = [];
  let b = 0;
  for (const s of order) {
    current.push(s.id);
    if (b < byes) {
      current.push(null);
      b++;
    }
  }

  const rounds: ArenaTournamentMatch[][] = [];
  let roundIndex = 0;
  while (current.length > 1) {
    const matches: ArenaTournamentMatch[] = [];
    const nextRound: string[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const a = current[i]!;
      const bId = current[i + 1] ?? null;
      if (!a) throw new Error('Tableau de tournoi invalide.');
      if (!bId) {
        matches.push({ fighterIds: [a, null], winnerId: a, fight: null });
        nextRound.push(a);
        continue;
      }
      const fight = runArenaFight(
        [byId.get(a)!, byId.get(bId)!],
        `${seed}:r${roundIndex}:m${i / 2}`,
      );
      const winnerId = fight.winnerId ?? a;
      matches.push({ fighterIds: [a, bId], winnerId, fight });
      nextRound.push(winnerId);
    }
    rounds.push(matches);
    current = nextRound;
    roundIndex++;
  }

  return { version: ARENA_ENGINE_VERSION, seed, rounds, winnerId: current[0]! };
}

// ─── Challenge in a channel ────────────────────────────────────────────────
//
// A challenge is a channel message (`arena` field). The server applies actions one at a time;
// it only keeps the seed: the app recomputes the exact same fight with playArenaMatch().

/** An open challenge that never starts expires after 15 minutes. */
export const ARENA_CHALLENGE_OPEN_MS = 15 * 60_000;
/** Time each player gets to pick their perk. */
export const ARENA_PICK_MS = 10_000;

export type ArenaMatchFormat = 'duel' | 'melee' | 'tournament';
export type ArenaMatchStatus = 'open' | 'picking' | 'done' | 'cancelled';
/** `rematch`: offer or accept a rematch (same bots and perks, new draw); `rematch_decline`: refuse it */
export type ArenaMatchAction =
  'join' | 'leave' | 'cancel' | 'launch' | 'pick' | 'rematch' | 'rematch_decline';

/** Time the other participants get to accept a rematch */
export const ARENA_REMATCH_MS = 30_000;

/** Rematch offered: restarts once every participant accepts, cancelled on the first refusal or when time runs out */
export interface ArenaRematch {
  requestedBy: string;
  accepted: string[];
  deadline: string;
  /** Refusal: final, no more rematch for this fight */
  declinedBy?: string | null;
}

export const ARENA_FORMAT_LABELS: Record<ArenaMatchFormat, string> = {
  duel: 'DUEL',
  melee: 'MÊLÉE',
  tournament: 'TOURNOI',
};

export interface ArenaMatchPlayer {
  userId: string;
  username: string;
  /** Bot when joining, refreshed at launch (no `look` in challenges from before skins) */
  bot: Omit<ArenaBotInput, 'look'> & { look?: ArenaLook };
  /** The 2 perks offered at launch */
  perkChoices: ArenaPerkId[];
  perk: ArenaPerkId | null;
  /** Sent to players during the pick, where `perk` is hidden: this player has picked */
  picked?: boolean;
}

export interface ArenaMatch {
  hostId: string;
  status: ArenaMatchStatus;
  format: ArenaMatchFormat | null;
  players: ArenaMatchPlayer[];
  createdAt: string;
  expiresAt: string;
  pickDeadline: string | null;
  seed: string | null;
  engineVersion: number;
  result: { winnerId: string | null; ranking: string[] } | null;
  /** When the fight was computed: the replay starts at that moment for everyone */
  resolvedAt?: string | null;
  rematch?: ArenaRematch | null;
}

export type ArenaAck = (res: { ok: boolean; error?: string }) => void;

/** Format set by the player count (2 = duel, 3 = free-for-all); above that, the host chooses. */
export function arenaFormatFor(
  playerCount: number,
  choice?: ArenaMatchFormat | null,
): ArenaMatchFormat {
  if (playerCount <= 2) return 'duel';
  if (playerCount === 3) return 'melee';
  return choice === 'tournament' ? 'tournament' : 'melee';
}

/** Challenge as sent to players: chosen perks stay hidden until the fight (the last to pick gains nothing). */
export function publicArenaMatch(match: ArenaMatch): ArenaMatch {
  if (match.status !== 'picking') return match;
  return {
    ...match,
    players: match.players.map((p) => ({ ...p, perk: null, picked: p.perk !== null })),
  };
}

/** Rematch waiting for answers (neither refused nor expired). */
export function isArenaRematchPending(match: ArenaMatch, now = Date.now()): boolean {
  const r = match.rematch;
  return Boolean(r && !r.declinedBy && now < new Date(r.deadline).getTime());
}

export function isArenaMatchExpired(match: ArenaMatch, now = Date.now()): boolean {
  return match.status === 'open' && now > new Date(match.expiresAt).getTime();
}

/** Challenge fighters (each player's bot + chosen perk). */
export function arenaMatchFighters(match: ArenaMatch): ArenaFighterSpec[] {
  return match.players.map((p) => arenaFighterFromBot(p.userId, p.bot, p.perk));
}

export type ArenaMatchOutcome =
  | { kind: 'fight'; fight: ArenaFightResult; ranking: string[]; winnerId: string | null }
  | {
      kind: 'tournament';
      tournament: ArenaTournamentResult;
      ranking: string[];
      winnerId: string | null;
    };

/** Plays the challenge (server for the result, app for the replay): same seed = same fight. */
export function playArenaMatch(match: ArenaMatch): ArenaMatchOutcome {
  if (!match.seed || !match.format) throw new Error('Défi pas encore lancé.');
  const fighters = arenaMatchFighters(match);
  if (match.format !== 'tournament') {
    const fight = runArenaFight(fighters, match.seed);
    return { kind: 'fight', fight, ranking: fight.ranking, winnerId: fight.winnerId };
  }
  const tournament = runArenaTournament(fighters, match.seed);
  // Ranking: the winner, then by the round each one was knocked out (latest first)
  const eliminatedAt = new Map<string, number>();
  tournament.rounds.forEach((round, r) => {
    for (const m of round)
      for (const id of m.fighterIds) if (id && id !== m.winnerId) eliminatedAt.set(id, r);
  });
  const ranking = [
    tournament.winnerId,
    ...[...eliminatedAt].sort((a, b) => b[1] - a[1]).map(([id]) => id),
  ];
  return { kind: 'tournament', tournament, ranking, winnerId: tournament.winnerId };
}

// ─── On-screen replay pacing ───────────────────────────────────────────────
//
// Shared: the app uses it to animate the fight, the server to know when it ends
// (no new challenge in the channel before "VICTOIRE DE …").

export const ARENA_INTRO_MS = 2400;
export const ARENA_OUTRO_MS = 4000;
export const ARENA_MATCH_GAP_MS = 2200;
/** Special attack wind-up: the fight freezes, the robot charges, the name comes in */
export const ARENA_CUTIN_MS = 2100;

export interface ArenaSegment {
  /** Start of the events in the timeline (ms) */
  start: number;
  /** Title shown before the fight (tournament), otherwise null */
  label: string | null;
  fighters: ArenaFighterSnapshot[];
  /** Events retimed to the show's pacing (see paceEvents) */
  events: ArenaEvent[];
  duration: number;
}

export interface ArenaTimeline {
  segments: ArenaSegment[];
  total: number;
  winnerId: string | null;
}

/**
 * Show pacing (fighting game conventions): the engine emits events at a fixed rate;
 * here each one gets the screen time it needs. Wind-up before special attacks,
 * hit stop after a blow, slow motion on a knockout, a pause when a perk triggers.
 */
function holdFor(e: ArenaEvent): number {
  switch (e.type) {
    case 'attack':
      return e.skill ? ARENA_CUTIN_MS + 380 : 480;
    case 'damage':
      if (e.crit) return 1000;
      if (e.counter) return 780;
      if (e.dot) return 650;
      return 580;
    case 'dodge':
      return 620;
    case 'heal':
      return 720;
    case 'shield':
      return 820;
    case 'stun':
      return 850;
    case 'infect':
    case 'weaken':
      return 650;
    case 'perk':
      return 1700;
    case 'skip':
      return 950;
    case 'cornered':
      return e.level > 0 ? 1000 : 250;
    case 'ko':
      return 1800;
    case 'end':
      return 0;
  }
}

function paceEvents(
  events: ArenaEvent[],
  fighterCount: number,
): { events: ArenaEvent[]; duration: number } {
  // Big free-for-alls: a bit faster so they don't drag on
  const k = fighterCount >= 6 ? 0.75 : fighterCount >= 4 ? 0.85 : 1;
  let t = 0;
  const paced = events.map((e) => {
    const out = { ...e, t } as ArenaEvent;
    t += holdFor(e) * k;
    return out;
  });
  return { events: paced, duration: Math.round(t + 400) };
}

/** Replay timeline, or null if the fight cannot be replayed (different engine). */
/** Title of a tournament match; the web passes a translated one. */
export type ArenaMatchLabel = (round: number | 'final', a: string, b: string) => string;
const frenchMatchLabel: ArenaMatchLabel = (round, a, b) =>
  `${round === 'final' ? 'FINALE' : `TOUR ${round}`} // ${a} contre ${b}`;

export function buildArenaTimeline(
  arena: ArenaMatch,
  matchLabel: ArenaMatchLabel = frenchMatchLabel,
): ArenaTimeline | null {
  if (arena.status !== 'done' || arena.engineVersion !== ARENA_ENGINE_VERSION) return null;
  let outcome;
  try {
    outcome = playArenaMatch(arena);
  } catch {
    return null;
  }
  if (outcome.kind === 'fight') {
    const f = outcome.fight;
    const paced = paceEvents(f.events, f.fighters.length);
    return {
      segments: [
        {
          start: ARENA_INTRO_MS,
          label: null,
          fighters: f.fighters,
          events: paced.events,
          duration: paced.duration,
        },
      ],
      total: ARENA_INTRO_MS + paced.duration + ARENA_OUTRO_MS,
      winnerId: outcome.winnerId,
    };
  }
  const names = new Map(arena.players.map((p) => [p.userId, p.bot.name]));
  const segments: ArenaSegment[] = [];
  let cursor = 0;
  const rounds = outcome.tournament.rounds;
  rounds.forEach((round, r) => {
    const stage = r === rounds.length - 1 ? 'final' : r + 1;
    for (const m of round) {
      if (!m.fight) continue;
      const [a, b] = m.fighterIds;
      const start = cursor + ARENA_MATCH_GAP_MS;
      const paced = paceEvents(m.fight.events, 2);
      segments.push({
        start,
        label: matchLabel(stage, names.get(a) ?? '???', names.get(b ?? '') ?? '???'),
        fighters: m.fight.fighters,
        events: paced.events,
        duration: paced.duration,
      });
      cursor = start + paced.duration;
    }
  });
  return { segments, total: cursor + ARENA_OUTRO_MS, winnerId: outcome.winnerId };
}

/** Moment (in the timeline) when "VICTOIRE DE …" shows: the card then reveals the result. */
export function arenaRevealOffset(timeline: ArenaTimeline): number {
  return timeline.total - ARENA_OUTRO_MS;
}

/** Moment (wall clock) when "VICTOIRE DE …" shows for a finished challenge, or 0 if unknown. */
export function arenaFightEndsAt(arena: ArenaMatch): number {
  if (arena.status !== 'done' || !arena.resolvedAt) return 0;
  const timeline = buildArenaTimeline(arena);
  return timeline ? new Date(arena.resolvedAt).getTime() + arenaRevealOffset(timeline) : 0;
}
