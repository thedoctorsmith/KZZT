import { describe, expect, it } from 'vitest';
import {
  ARENA_DEFAULT_STATS,
  arenaFighterFromBot,
  arenaMaxHp,
  createArenaRng,
  runArenaFight,
  runArenaTournament,
  type ArenaFighterSpec,
} from './arena.js';

const fighter = (id: string, skill: ArenaFighterSpec['skills'][number]) =>
  arenaFighterFromBot(id, { name: id.toUpperCase(), stats: ARENA_DEFAULT_STATS, skill }, null);

const duel = [fighter('a', 'overclock'), fighter('b', 'emp')];

describe('arena random generator', () => {
  it('gives the same sequence for the same seed, in [0, 1)', () => {
    const r1 = createArenaRng('seed-1');
    const r2 = createArenaRng('seed-1');
    const s1 = Array.from({ length: 50 }, r1);
    expect(Array.from({ length: 50 }, r2)).toEqual(s1);
    expect(s1.every((n) => n >= 0 && n < 1)).toBe(true);
  });

  it('gives another sequence for another seed', () => {
    const r1 = createArenaRng('seed-1');
    const r2 = createArenaRng('seed-2');
    expect(Array.from({ length: 10 }, r1)).not.toEqual(Array.from({ length: 10 }, r2));
  });
});

describe('arena fight', () => {
  it('is deterministic: the same seed replays the same fight', () => {
    expect(runArenaFight(duel, 'fight-42')).toEqual(runArenaFight(duel, 'fight-42'));
  });

  it('ranks every fighter once, winner first', () => {
    for (const seed of ['s1', 's2', 's3', 's4', 's5']) {
      const result = runArenaFight(duel, seed);
      expect([...result.ranking].sort()).toEqual(['a', 'b']);
      if (result.winnerId) expect(result.ranking[0]).toBe(result.winnerId);
      expect(result.events.length).toBeGreaterThan(0);
    }
  });

  it('starts every fighter at the health given by its stats', () => {
    const result = runArenaFight(duel, 'hp');
    for (const f of result.fighters) {
      expect(f.maxHp).toBe(arenaMaxHp({ level: 1, stats: ARENA_DEFAULT_STATS }));
    }
  });

  it('works with a free-for-all of several fighters', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map((id) => fighter(id, 'shockwave'));
    const result = runArenaFight(many, 'melee');
    expect(result.ranking).toHaveLength(5);
  });
});

describe('arena tournament', () => {
  it('is deterministic and crowns one of the fighters', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => fighter(id, 'repair'));
    const t1 = runArenaTournament(six, 'cup');
    expect(runArenaTournament(six, 'cup')).toEqual(t1);
    expect(six.map((f) => f.id)).toContain(t1.winnerId);
  });
});
