/**
 * Replays arena fights in the banner above the chat.
 *
 * The server only keeps the seed: the fight is recomputed here (playArenaMatch), then cut into
 * a timeline (intro, fight(s), ending). The robots' state at any moment is derived from the
 * events already played: a member who arrives mid-fight picks it up where it is.
 */
import { useSyncExternalStore } from 'react';
import {
  ARENA_CUTIN_MS,
  arenaRevealOffset,
  type ArenaCorneredLevel,
  type ArenaMatch,
  type ArenaPerkId,
  type ArenaSegment,
  type ArenaTimeline,
} from '@kzzt/shared';
import i18n, { label } from '../i18n';
import type { ArenaMatchLabel } from '@kzzt/shared';

// Replay timeline: computed in the shared package (the server also uses it to know
// when a fight ends on screen)
export {
  ARENA_CUTIN_MS,
  ARENA_INTRO_MS,
  ARENA_MATCH_GAP_MS,
  ARENA_OUTRO_MS,
  arenaRevealOffset,
  buildArenaTimeline,
  type ArenaSegment,
  type ArenaTimeline,
} from '@kzzt/shared';

// ─── Robot state at a given moment ─────────────────────────────────────────

export type ArenaFloatKind =
  'damage' | 'crit' | 'counter' | 'dot' | 'heal' | 'info' | 'dodge' | 'perk';

/** The robot's face, picked at every moment from what is happening to it. */
export type ArenaExpression =
  'idle' | 'focus' | 'angry' | 'hurt' | 'dizzy' | 'worried' | 'happy' | 'sad' | 'ko';

export interface ArenaFighterView {
  id: string;
  name: string;
  maxHp: number;
  hp: number;
  shield: number;
  alive: boolean;
  cornered: ArenaCorneredLevel;
  stunned: boolean;
  /** Lunge toward the target during an attack: −1 (left), 1 (right), 0 */
  lunge: -1 | 0 | 1;
  /** Jump in place (shockwave) */
  jump: boolean;
  /** Sidestep to dodge: −1 (left), 1 (right), 0 */
  evade: -1 | 0 | 1;
  /** Moment the hit landed (spark on the robot that was hit) */
  sparkT: number | null;
  /** Moment of the last hit taken (restarts the shake animation) */
  lastHitT: number | null;
  /** The last hit taken was critical (stronger shake) */
  lastHitCrit: boolean;
  /** Charging for a special attack */
  charging: boolean;
  /** Perk that just triggered (the robot glows in its color) */
  perkGlow: { key: string; perk: ArenaPerkId } | null;
  expression: ArenaExpression;
}

export interface ArenaFloat {
  key: string;
  fighterId: string;
  text: string;
  kind: ArenaFloatKind;
  /** Display duration (ms), longer for text to read */
  duration: number;
}

/** Display time of floating text: long enough to be read */
const FLOAT_DURATION: Record<ArenaFloatKind, number> = {
  damage: 1800,
  crit: 2100,
  counter: 2000,
  dot: 1900,
  heal: 1900,
  info: 2100,
  dodge: 1800,
  perk: 2600,
};

export interface ArenaCutIn {
  key: string;
  actorId: string;
  actorName: string;
  skillName: string;
  skillDescription: string;
}

export interface ArenaSceneView {
  fighters: ArenaFighterView[];
  floats: ArenaFloat[];
  /** Special attack winding up (dimmed screen, attack name) */
  cutIn: ArenaCutIn | null;
  /** Shake of the whole banner (crit, knockout) */
  quakeKey: string | null;
  winnerId: string | null;
}

const LUNGE_MS = 300;
const SPARK_MS = 280;
const HIT_MS = 450;
const GLOW_MS = 1700;
const FOCUS_MS = 500;
const QUAKE_MS = 350;

/** Small stable hash (frowns that look "random" but are identical for every viewer). */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** State of a fight `tau` ms after its first event. */
export function arenaSceneAt(segment: ArenaSegment, tau: number, segIndex = 0): ArenaSceneView {
  const order = new Map(segment.fighters.map((f, i) => [f.id, i]));
  const names = new Map(segment.fighters.map((f) => [f.id, f.name]));
  const fighters = new Map<string, ArenaFighterView>(
    segment.fighters.map((f) => [
      f.id,
      {
        id: f.id,
        name: f.name,
        maxHp: f.maxHp,
        hp: f.maxHp,
        shield: 0,
        alive: true,
        cornered: 0,
        stunned: false,
        lunge: 0,
        jump: false,
        evade: 0,
        sparkT: null,
        lastHitT: null,
        lastHitCrit: false,
        charging: false,
        perkGlow: null,
        expression: 'idle',
      },
    ]),
  );
  const focusUntil = new Map<string, number>();
  const dirTo = (from: string, to: string): -1 | 0 | 1 => {
    const d = (order.get(to) ?? 0) - (order.get(from) ?? 0);
    return d > 0 ? 1 : d < 0 ? -1 : 0;
  };
  const floats: ArenaFloat[] = [];
  let cutIn: ArenaCutIn | null = null;
  let quakeKey: string | null = null;
  let winnerId: string | null = null;

  segment.events.forEach((e, i) => {
    if (e.t > tau) return;
    const age = tau - e.t;
    const key = `${segIndex}-${i}`;
    const float = (fighterId: string, text: string, kind: ArenaFloatKind) => {
      const duration = FLOAT_DURATION[kind];
      if (age < duration) floats.push({ key, fighterId, text, kind, duration });
    };
    switch (e.type) {
      case 'attack': {
        const actor = fighters.get(e.actor);
        if (!actor) break;
        // Special attack: wind-up, then lunge
        const windup = e.skill ? ARENA_CUTIN_MS : 0;
        if (e.skill && age < ARENA_CUTIN_MS) {
          actor.charging = true;
          cutIn = {
            key,
            actorId: e.actor,
            actorName: names.get(e.actor) ?? '???',
            skillName: label('arenaSkillName', e.skill),
            skillDescription: label('arenaSkillDesc', e.skill),
          };
        }
        // Anticipation: the robot focuses; the lunge plays at the moment of impact (damage or dodge)
        if (!e.target && age >= windup && age < windup + LUNGE_MS) actor.jump = true;
        focusUntil.set(e.actor, e.t + windup + FOCUS_MS);
        break;
      }
      case 'damage': {
        const target = fighters.get(e.target);
        if (!target) break;
        // Action → impact: the attacker charges its target, spark on the robot that was hit
        if (!e.dot && age < LUNGE_MS) {
          const attacker = fighters.get(e.actor);
          if (attacker && attacker !== target && !attacker.jump)
            attacker.lunge = dirTo(e.actor, e.target);
        }
        if (!e.dot && age < SPARK_MS) target.sparkT = e.t;
        target.hp = e.hp;
        target.shield = Math.max(0, target.shield - e.absorbed);
        if (age < HIT_MS && e.amount > 0) {
          target.lastHitT = e.t;
          target.lastHitCrit = Boolean(e.crit);
        }
        if (e.crit && age < QUAKE_MS) quakeKey = key;
        if (e.amount === 0 && e.absorbed > 0) float(e.target, i18n.t('arenaFloat.blocked'), 'info');
        else if (e.crit) float(e.target, i18n.t('arenaFloat.crit', { amount: e.amount }), 'crit');
        else if (e.counter)
          float(e.target, i18n.t('arenaFloat.counter', { amount: e.amount }), 'counter');
        else if (e.dot) float(e.target, i18n.t('arenaFloat.poison', { amount: e.amount }), 'dot');
        else float(e.target, `−${e.amount}`, 'damage');
        break;
      }
      case 'dodge': {
        // The attacker charges, the target sidesteps
        if (age < LUNGE_MS) {
          const attacker = fighters.get(e.actor);
          const target = fighters.get(e.target);
          if (attacker && !attacker.jump) attacker.lunge = dirTo(e.actor, e.target);
          if (target) target.evade = dirTo(e.actor, e.target);
        }
        float(e.target, i18n.t('arenaFloat.dodge'), 'dodge');
        break;
      }
      case 'heal': {
        const f = fighters.get(e.actor);
        if (f) f.hp = e.hp;
        // The heal says where it comes from: VOL DE VIE perk (right before) or SOIN attack
        const prev = segment.events[i - 1];
        if (prev?.type === 'perk' && prev.perk === 'siphon')
          float(
            e.actor,
            `${label('arenaPerkName', 'siphon')} ${i18n.t('arenaLog.hpGain', { amount: e.amount })}`,
            'perk',
          );
        else
          float(
            e.actor,
            `${label('arenaSkillName', 'repair')} ${i18n.t('arenaLog.hpGain', { amount: e.amount })}`,
            'heal',
          );
        break;
      }
      case 'shield': {
        const f = fighters.get(e.actor);
        if (f) f.shield = e.amount;
        float(e.actor, i18n.t('arenaFloat.shield', { amount: e.amount }), 'info');
        break;
      }
      case 'stun': {
        const f = fighters.get(e.target);
        if (f) f.stunned = true;
        float(e.target, i18n.t('arenaFloat.stunned'), 'info');
        break;
      }
      case 'skip': {
        const f = fighters.get(e.actor);
        // It stays dazed while it misses its turn
        if (f && age >= 900) f.stunned = false;
        break;
      }
      case 'infect':
        float(e.target, i18n.t('arenaFloat.poisoned'), 'dot');
        break;
      case 'weaken':
        float(e.target, i18n.t('arenaFloat.weakened'), 'info');
        break;
      case 'perk': {
        const f = fighters.get(e.actor);
        if (f && age < GLOW_MS) f.perkGlow = { key, perk: e.perk };
        // VOL DE VIE is announced together with the heal that follows ("VOL DE VIE +2 PV")
        if (e.perk !== 'siphon') float(e.actor, `${label('arenaPerkName', e.perk)} !`, 'perk');
        break;
      }
      case 'cornered': {
        const f = fighters.get(e.actor);
        if (f) f.cornered = e.level;
        if (e.level > 0) float(e.actor, 'DOS AU MUR', 'counter');
        break;
      }
      case 'ko': {
        const f = fighters.get(e.actor);
        if (f) {
          f.alive = false;
          f.hp = 0;
          f.stunned = false;
          f.cornered = 0;
          f.charging = false;
        }
        if (age < QUAKE_MS + 150) quakeKey = key;
        break;
      }
      case 'end':
        winnerId = e.winner;
        break;
    }
  });

  // Expressions: the "strongest" situation wins
  for (const f of fighters.values()) {
    if (!f.alive) f.expression = 'ko';
    else if (winnerId === f.id) f.expression = 'happy';
    else if (f.stunned) f.expression = 'dizzy';
    else if (f.lastHitT !== null) f.expression = 'hurt';
    else if (f.charging || f.cornered > 0 || f.perkGlow?.perk === 'berserk') f.expression = 'angry';
    else if ((focusUntil.get(f.id) ?? -1) > tau) f.expression = 'focus';
    else if (f.hp < f.maxHp * 0.3) f.expression = 'worried';
    else {
      // Every now and then, a glare at the opponent (same moment for every viewer)
      const bucket = Math.floor((tau + (hash(f.id) % 2000)) / 2200);
      f.expression = hash(`${f.id}:${bucket}`) % 5 === 0 ? 'focus' : 'idle';
    }
  }

  return {
    fighters: segment.fighters.map((f) => fighters.get(f.id)!),
    floats,
    cutIn,
    quakeKey,
    winnerId,
  };
}

// ─── Fight being played ────────────────────────────────────────────────────

export interface ArenaPlaying {
  messageId: string;
  channelId: string;
  arena: ArenaMatch;
  timeline: ArenaTimeline;
  /** Moment (local clock) when the timeline starts */
  startAt: number;
}

interface PlayerState {
  playing: ArenaPlaying | null;
  collapsed: boolean;
}

let state: PlayerState = { playing: null, collapsed: false };
const listeners = new Set<() => void>();
/** End of each fight's first showing: the winner stays hidden until then */
const revealAt = new Map<string, number>();
/** Fights whose banner was closed: no automatic restart */
const dismissed = new Set<string>();

const set = (next: Partial<PlayerState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

export const arenaPlayer = {
  /** Plays a fight. `replay`: replay requested (does not hide the result). */
  play(
    messageId: string,
    channelId: string,
    arena: ArenaMatch,
    timeline: ArenaTimeline,
    startAt: number,
    replay = false,
  ) {
    if (!replay) revealAt.set(messageId, startAt + arenaRevealOffset(timeline));
    dismissed.delete(messageId);
    set({ playing: { messageId, channelId, arena, timeline, startAt } });
  },
  /** Closes the banner; the card's result then shows right away. */
  close() {
    const p = state.playing;
    if (p) {
      dismissed.add(p.messageId);
      const reveal = revealAt.get(p.messageId);
      if (reveal && reveal > Date.now()) revealAt.set(p.messageId, Date.now());
    }
    set({ playing: null });
  },
  /** Latest version of the challenge being played (rematch offered, accepted…), same fight */
  sync(messageId: string, arena: ArenaMatch) {
    const p = state.playing;
    if (p?.messageId === messageId && p.arena !== arena) set({ playing: { ...p, arena } });
  },
  /** Natural end of the replay */
  finished(messageId: string) {
    if (state.playing?.messageId === messageId) set({ playing: null });
  },
  toggleCollapsed() {
    set({ collapsed: !state.collapsed });
  },
  revealTime: (messageId: string) => revealAt.get(messageId),
  isDismissed: (messageId: string) => dismissed.has(messageId),
  current: () => state.playing,
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useArenaPlayer(): PlayerState {
  return useSyncExternalStore(subscribe, () => state);
}

/** Translated title of a tournament match, for buildArenaTimeline. */
export const arenaMatchLabel: ArenaMatchLabel = (round, a, b) =>
  i18n.t('arena.match', {
    round: round === 'final' ? i18n.t('arena.final') : i18n.t('arena.round', { n: round }),
    a,
    b,
  });
