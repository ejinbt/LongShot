// src/server/core/botBrain.ts — TEST TOOL: how a test bot decides its tip. Pure (no Devvit), so it can be unit-tested.
// Each bot has a fixed persona (by its number), so it plays the same way every day and the leaderboard shows
// which style pays. Bots tip one after another and see the tips placed before them, like a real crowd filling up.

import type { Conditions } from '../../shared/engine.ts';
import type { Horse, Tip } from '../../shared/types.ts';

export type Persona = 'form' | 'value' | 'going' | 'herd' | 'spoiler' | 'longshot';

/** Mix of styles in a crowd of bots (bot number → persona). Form players are the biggest group, as in real crowds. */
const MIX: readonly Persona[] = ['form', 'value', 'form', 'going', 'herd', 'spoiler', 'form', 'value', 'longshot', 'going'];
export const personaOf = (botNumber: number): Persona => MIX[(botNumber - 1) % MIX.length];

export const PERSONA_NAME: Record<Persona, string> = {
  form: 'FormBot',
  value: 'ValueBot',
  going: 'GoingBot',
  herd: 'HerdBot',
  spoiler: 'SpoilerBot',
  longshot: 'LongshotBot',
};

export interface BotView {
  horses: readonly Horse[];
  conditions: Conditions;
  /** Win chance per horse with no crowd (index-aligned with horses). */
  chances: readonly number[];
  /** Tips placed so far per horse, this bot not included (index-aligned). */
  counts: readonly number[];
}

/** How well today's conditions suit a horse: the same facts the Paddock Report shows. */
export function suits(h: Horse, c: Conditions): number {
  let s = 0;
  const fit = c.track === 'muddy' ? h.mud : c.track === 'snow' ? h.snow : c.track === 'night' ? h.night : 'neutral';
  if (fit === 'loves') s += 2;
  if (fit === 'hates') s -= 2;
  if (c.dist === 'sprint') s += h.speed >= 4 ? 1 : h.speed <= 2 ? -1 : 0;
  if (c.dist === 'marathon') s += h.stamina >= 4 ? 1 : h.stamina <= 2 ? -1 : 0;
  if (h.nerves === 'nervous' && c.crowd === 'loud') s -= 1;
  return s;
}

/** Points a win would pay if this bot joins the horse's backers now (same formula as pointsFor). */
function winPay(counts: readonly number[], i: number): number {
  const total = counts.reduce((a, b) => a + b, 0) + 1;
  return 10 + Math.round(100 * (1 - (counts[i] + 1) / total));
}

/** Expected points of tipping horse i: win pay, plus a rough 20/10 for places (~ chance each). */
function expected(v: BotView, i: number): number {
  const p = v.chances[i];
  return p * winPay(v.counts, i) + Math.min(1, p * 1.2) * 20 + Math.min(1, p * 1.1) * 10;
}

export function botTip(persona: Persona, v: BotView, rand: () => number): Tip {
  const n = v.horses.length;
  const idx = [...Array(n).keys()];
  const id = (i: number) => v.horses[i].id;
  // Every bot misreads a little: no two bots of a style pick exactly alike.
  const noisy = (score: (i: number) => number, noise: number) => idx.map((i) => score(i) * (1 + (rand() - 0.5) * noise));
  const best = (scores: number[], among = idx) => among.reduce((b, i) => (scores[i] > scores[b] ? i : b), among[0]);
  const crowdFav = best(v.counts.map((c, i) => c + v.chances[i] * 0.01)); // most tipped so far (form breaks ties)
  const strongestRival = (me: number) => best(v.chances.map((p) => p), idx.filter((i) => i !== me));

  let pick: number;
  switch (persona) {
    case 'form': // follow the form guide, weighted by win chance
      pick = weighted(idx, v.chances.map((p) => p + 0.03), rand);
      break;
    case 'value': // best expected points: a good horse the crowd is ignoring
      pick = best(noisy((i) => expected(v, i), 0.3));
      break;
    case 'going': // reads the Paddock Report: who loves today's conditions
      pick = best(noisy((i) => suits(v.horses[i], v.conditions) + v.chances[i] * 4, 0.4));
      break;
    case 'herd': // back whoever the crowd is backing
      pick = v.counts.some((c) => c > 0) && rand() < 0.8 ? crowdFav : weighted(idx, v.chances, rand);
      break;
    case 'spoiler': // back a decent horse, then bell the crowd's favourite
      pick = best(noisy((i) => expected(v, i), 0.5));
      break;
    case 'longshot': // one of the three weakest, always fed carrots
      pick = weighted([...idx].sort((a, b) => v.chances[a] - v.chances[b]).slice(0, 3), [3, 2, 1], rand);
      break;
  }

  // Crowd action: carrots for your own horse, or the bell for the horse most likely to beat it.
  const r = rand();
  switch (persona) {
    case 'longshot':
      return { horseId: id(pick), action: { kind: 'carrot', horseId: id(pick) } };
    case 'spoiler': {
      const target = crowdFav !== pick && v.counts[crowdFav] > 0 ? crowdFav : strongestRival(pick);
      return { horseId: id(pick), action: { kind: 'bell', horseId: id(target) } };
    }
    case 'herd':
      return r < 0.6 ? { horseId: id(pick), action: { kind: 'carrot', horseId: id(pick) } } : { horseId: id(pick) };
    default:
      if (r < 0.45) return { horseId: id(pick), action: { kind: 'carrot', horseId: id(pick) } };
      if (r < 0.75) return { horseId: id(pick), action: { kind: 'bell', horseId: id(strongestRival(pick)) } };
      return { horseId: id(pick) };
  }
}

function weighted(items: readonly number[], weights: readonly number[], rand: () => number): number {
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}
