// src/tools/sim.ts — Compare game-feel presets on thousands of simulated races. Nothing touches Reddit.
//   npm run sim                 all presets, 2000 races each
//   npm run sim -- 5000         more races
//   npm run sim -- 2000 medium  one preset

import { ROSTER } from '../shared/roster.ts';
import type { Horse } from '../shared/types.ts';
import {
  TUNING_PRESETS,
  conditionsFromSeed,
  mulberry32,
  simulateRace,
  winChances,
  type Effects,
  type Tuning,
} from '../shared/engine.ts';

const races = Number(process.argv[2]) || 2000;
const only = process.argv[3];
const horses: Horse[] = ROSTER.map(({ startForm, ...h }) => ({ ...h, form: startForm }));
const zeros = () => horses.map(() => 0);

/** A realistic crowd: picks follow the form guide, 35% carrot their pick, 20% bell a fancied rival. */
function mixedCrowd(rand: () => number, players: number, chances: number[]): Effects {
  const carrots = zeros();
  const bells = zeros();
  const w = chances.map((p) => p + 0.05);
  const pick = (exclude = -1) => {
    const total = w.reduce((a, b, i) => a + (i === exclude ? 0 : b), 0);
    let r = rand() * total;
    for (let i = 0; i < w.length; i++) {
      if (i === exclude) continue;
      r -= w[i];
      if (r <= 0) return i;
    }
    return w.length - 1 === exclude ? w.length - 2 : w.length - 1;
  };
  for (let p = 0; p < players; p++) {
    const h = pick();
    const roll = rand();
    if (roll < 0.35) carrots[h]++;
    else if (roll < 0.55) bells[pick(h)]++;
  }
  return { carrots, bells, players };
}

function measure(tuning: Tuning, players: number) {
  let upsets = 0, favWins = 0, mixedChanged = 0, carrotUnderdog = 0, bellFav = 0, moments = 0;
  for (let s = 1; s <= races; s++) {
    const seed = Math.imul(s, 2654435761) >>> 0;
    const cond = conditionsFromSeed(seed);
    const chances = winChances(horses, cond, null, seed ^ 0x51ed, 60, tuning);
    const fav = chances.indexOf(Math.max(...chances));
    const dog = chances.indexOf(Math.min(...chances));
    const none = { carrots: zeros(), bells: zeros(), players };

    const base = simulateRace(horses, cond, none, seed, tuning).order[0];
    const baseIdx = horses.findIndex((h) => h.id === base);
    if (baseIdx === fav) favWins++;
    if (chances[baseIdx] < 0.12) upsets++;

    const mixed = simulateRace(horses, cond, mixedCrowd(mulberry32(seed ^ 0x9e37), players, chances), seed, tuning);
    if (mixed.order[0] !== base) mixedChanged++;
    if (mixed.events.some((e) => e.kind)) moments++;

    const allCarrot = { ...none, carrots: zeros().map((_, i) => (i === dog ? players : 0)) };
    if (simulateRace(horses, cond, allCarrot, seed, tuning).order[0] === horses[dog].id) carrotUnderdog++;

    const allBell = { ...none, bells: zeros().map((_, i) => (i === fav ? players : 0)) };
    if (simulateRace(horses, cond, allBell, seed, tuning).order[0] === horses[fav].id) bellFav++;
  }
  const pct = (n: number) => `${Math.round((100 * n) / races)}%`.padStart(4);
  return { fav: pct(favWins), upsets: pct(upsets), mixed: pct(mixedChanged), moments: pct(moments), carrot: pct(carrotUnderdog), bell: pct(bellFav) };
}

console.log(`${races} races per row. "Upset" = winner had under 12% chance before the race.\n`);
console.log('preset   players | favourite wins | upsets | 🥕/🔔 moment | mixed crowd flips winner | all carrot underdog -> it wins | all bell favourite -> it still wins');
for (const [name, tuning] of Object.entries(TUNING_PRESETS)) {
  if (only && name !== only) continue;
  for (const players of [5, 20, 50]) {
    const m = measure(tuning, players);
    console.log(
      `${name.padEnd(8)} ${String(players).padStart(7)} | ${m.fav.padStart(14)} | ${m.upsets.padStart(6)} | ${m.moments.padStart(11)} | ${m.mixed.padStart(24)} | ${m.carrot.padStart(30)} | ${m.bell.padStart(34)}`
    );
  }
}
