/**
 * Bot arena balancing simulation: plays thousands of fights and prints win
 * rates (profiles, special attacks, perks, "Dos au mur"), durations and stability.
 *
 * Usage: pnpm tsx scripts/arena-sim.ts [fights per test, 2000 by default]
 */
import {
  ARENA_PERK_IDS,
  ARENA_SKILL_IDS,
  ARENA_TUNING,
  runArenaFight,
  runArenaTournament,
  type ArenaFighterSpec,
  type ArenaPerkId,
  type ArenaSkillId,
  type ArenaStats,
} from '../packages/shared/src/arena.js';

const N = Number(process.argv[2]) || 2000;
const pct = (n: number) => `${(n * 100).toFixed(1).padStart(5)} %`;
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const BALANCED: ArenaStats = { vitality: 5, strength: 5, agility: 5, speed: 5 };
const bot = (
  id: string,
  stats: ArenaStats = BALANCED,
  skills: ArenaSkillId[] = [],
  perks: ArenaPerkId[] = [],
  level = 1,
): ArenaFighterSpec => ({ id, name: id.toUpperCase(), level, stats, skills, perks });

/** Duel: win rate of A against B (positions alternate to avoid any bias). */
function duel(a: ArenaFighterSpec, b: ArenaFighterSpec, tag: string) {
  let winsA = 0;
  let timeouts = 0;
  let duration = 0;
  for (let i = 0; i < N; i++) {
    const order = i % 2 === 0 ? [a, b] : [b, a];
    const r = runArenaFight(order, `${tag}:${i}`);
    if (r.winnerId === a.id) winsA++;
    if (
      r.events.at(-1)?.type === 'end' &&
      (r.events.at(-1) as { reason: string }).reason === 'timeout'
    )
      timeouts++;
    duration += r.durationMs;
  }
  return { winRate: winsA / N, timeouts: timeouts / N, avgDuration: duration / N };
}

console.log(`\n=== ARÈNE : simulation (${N} combats par test) ===\n`);

// 1. Determinism
{
  const specs = [
    bot('a', BALANCED, ['emp', 'virus']),
    bot('b', BALANCED, ['burst']),
    bot('c', BALANCED, ['shockwave']),
  ];
  const r1 = JSON.stringify(runArenaFight(specs, 'det'));
  const r2 = JSON.stringify(runArenaFight(specs, 'det'));
  const r3 = JSON.stringify(runArenaFight(specs, 'det-2'));
  console.log(
    `Déterminisme : même graine → ${r1 === r2 ? 'identique ✓' : 'DIFFÉRENT ✗'} ; autre graine → ${r1 !== r3 ? 'différent ✓' : 'IDENTIQUE ✗'}`,
  );
}

// 2. Duel miroir
{
  const r = duel(bot('a'), bot('b'), 'mirror');
  console.log(
    `\n[Duel miroir] A gagne ${pct(r.winRate)} (attendu ≈ 50 %) — durée moyenne ${sec(r.avgDuration)}, fins au temps ${pct(r.timeouts)}`,
  );
}

// 3. Profiles (4 everywhere + 6 points in one stat)
const PROFILES: Record<string, ArenaStats> = {
  TANK: { vitality: 10, strength: 4, agility: 4, speed: 4 },
  BRUTE: { vitality: 4, strength: 10, agility: 4, speed: 4 },
  AGILE: { vitality: 4, strength: 4, agility: 10, speed: 4 },
  RAPIDE: { vitality: 4, strength: 4, agility: 4, speed: 10 },
  ÉQUILIBRÉ: { vitality: 6, strength: 6, agility: 5, speed: 5 },
};
{
  console.log(
    '\n[Profils] taux de victoire moyen contre les autres profils (idéal : tous proches de 50 %)',
  );
  const names = Object.keys(PROFILES);
  for (const n of names) {
    let total = 0;
    const detail: string[] = [];
    for (const m of names) {
      if (m === n) continue;
      const r = duel(bot(n, PROFILES[n]), bot(m, PROFILES[m]), `prof:${n}:${m}`);
      total += r.winRate;
      detail.push(`${m} ${(r.winRate * 100).toFixed(0)}%`);
    }
    console.log(`  ${n.padEnd(10)} ${pct(total / (names.length - 1))}   (${detail.join(', ')})`);
  }
}

// 4. Special attacks: bot with the attack against a bot without one, then against the average of the others
{
  console.log(
    '\n[Attaques spéciales] vs bot sans attaque | vs les autres attaques (idéal : 2e colonne proche de 50 %)',
  );
  for (const s of ARENA_SKILL_IDS) {
    const vsNone = duel(bot('a', BALANCED, [s]), bot('b'), `skill:${s}`).winRate;
    let total = 0;
    for (const o of ARENA_SKILL_IDS) {
      if (o === s) continue;
      total += duel(bot('a', BALANCED, [s]), bot('b', BALANCED, [o]), `skillvs:${s}:${o}`).winRate;
    }
    console.log(`  ${s.padEnd(10)} ${pct(vsNone)} | ${pct(total / (ARENA_SKILL_IDS.length - 1))}`);
  }
}

// 5. Bonus passifs
{
  console.log('\n[Bonus] bot avec le bonus vs bot sans bonus (idéal : 55 à 65 %)');
  for (const p of ARENA_PERK_IDS) {
    const r = duel(bot('a', BALANCED, ['burst'], [p]), bot('b', BALANCED, ['burst']), `perk:${p}`);
    console.log(`  ${p.padEnd(10)} ${pct(r.winRate)}`);
  }
}

// 6. Progression: a bot one level ahead (+2 stat points)
{
  console.log('\n[Progression] bot plus avancé vs bot niveau 1');
  const plus = (levels: number) =>
    bot(
      'a',
      { ...BALANCED, strength: BALANCED.strength + levels, vitality: BALANCED.vitality + levels },
      [],
      [],
      1 + levels,
    );
  for (const lv of [1, 3, 5]) {
    const r = duel(plus(lv), bot('b'), `lvl:${lv}`);
    console.log(`  +${lv} niveau(x) : ${pct(r.winRate)}`);
  }
}

// 7. Free-for-all: fairness of positions and the effect of "Dos au mur"
function melee(count: number, tag: string) {
  const wins = new Map<string, number>();
  let duration = 0;
  let corneredFights = 0;
  let corneredWins = 0;
  let corneredBots = 0;
  let mostCorneredWins = 0;
  let mostCorneredFights = 0;
  for (let i = 0; i < N; i++) {
    const specs = Array.from({ length: count }, (_, k) => bot(`p${k}`));
    const r = runArenaFight(specs, `${tag}:${count}:${i}`);
    duration += r.durationMs;
    if (r.winnerId) wins.set(r.winnerId, (wins.get(r.winnerId) ?? 0) + 1);
    const cornered = new Set(
      r.events.flatMap((e) => (e.type === 'cornered' && e.level > 0 ? [e.actor] : [])),
    );
    if (cornered.size > 0) corneredFights++;
    corneredBots += cornered.size;
    if (r.winnerId && cornered.has(r.winnerId)) corneredWins++;
    // Time spent with the back to the wall per bot: does the most surrounded one win often enough?
    const since = new Map<string, number>();
    const total = new Map<string, number>();
    const close = (id: string, t: number) => {
      const s0 = since.get(id);
      if (s0 !== undefined) total.set(id, (total.get(id) ?? 0) + t - s0);
      since.delete(id);
    };
    for (const e of r.events) {
      if (e.type === 'cornered') {
        if (e.level > 0 && !since.has(e.actor)) since.set(e.actor, e.t);
        if (e.level === 0) close(e.actor, e.t);
      } else if (e.type === 'ko') close(e.actor, e.t);
    }
    for (const id of [...since.keys()]) close(id, r.durationMs);
    const top = [...total].sort((x, y) => y[1] - x[1])[0];
    if (top && top[1] > 2000) {
      mostCorneredFights++;
      if (top[0] === r.winnerId) mostCorneredWins++;
    }
  }
  const places = [...wins.values()].map((w) => w / N);
  return {
    spread: `${pct(Math.min(...places))} → ${pct(Math.max(...places))}`,
    avgDuration: duration / N,
    corneredFights: corneredFights / N,
    corneredShare: corneredBots / (N * count),
    corneredWinShare: corneredWins / N,
    mostCorneredWinRate: mostCorneredFights ? mostCorneredWins / mostCorneredFights : 0,
  };
}
{
  console.log('\n[Mêlée] équité des places (attendu ≈ 1/n chacun) et « Dos au mur »');
  for (const count of [3, 4, 6]) {
    const r = melee(count, 'melee');
    console.log(
      `  ${count} bots : victoires par place ${r.spread} — durée ${sec(r.avgDuration)} — combats avec un bot dos au mur ${pct(r.corneredFights)}` +
        ` — le bot resté le plus longtemps dos au mur gagne ${pct(r.mostCorneredWinRate)} (neutre = ${pct(1 / count)})`,
    );
  }

  // Comparison without "Dos au mur" (setting turned off for the test)
  const tuning = ARENA_TUNING as unknown as Record<string, number[]>;
  const saved = {
    dr: tuning.corneredDamageReduction!,
    cc: tuning.corneredCounterChance!,
    cd: tuning.corneredExtraCooldownTick!,
  };
  tuning.corneredDamageReduction = [0, 0, 0];
  tuning.corneredCounterChance = [0, 0, 0];
  tuning.corneredExtraCooldownTick = [0, 0, 0];
  const off = melee(3, 'melee-off');
  tuning.corneredDamageReduction = saved.dr;
  tuning.corneredCounterChance = saved.cc;
  tuning.corneredExtraCooldownTick = saved.cd;
  console.log(
    `  3 bots SANS dos au mur : le bot le plus longtemps visé par 2 gagne ${pct(off.mostCorneredWinRate)}`,
  );
}

// 8. Tournois
{
  for (const count of [4, 5, 8]) {
    const specs = Array.from({ length: count }, (_, k) =>
      bot(`t${k}`, BALANCED, [ARENA_SKILL_IDS[k % ARENA_SKILL_IDS.length]!]),
    );
    const t = runArenaTournament(specs, `tournoi-${count}`);
    const matches = t.rounds.flat();
    const ok = matches.every((m) => m.fighterIds.includes(m.winnerId));
    console.log(
      `\n[Tournoi ${count} bots] ${t.rounds.length} tours, ${matches.filter((m) => m.fight).length} duels, ` +
        `${matches.filter((m) => !m.fight).length} exemption(s), vainqueur ${t.winnerId} ${ok ? '✓' : '✗ tableau incohérent'}`,
    );
  }
}
console.log('');
