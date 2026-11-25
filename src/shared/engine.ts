// src/shared/engine.ts — Deterministic race engine shared by server (authoritative) and client (mock replay).
// Same inputs + same seed => identical race on every device. No Math.random(), no Date, no I/O.
// Tuning comes from the balanced prototype (5,000-race check): see src/shared/engine.test.ts.

import type { Horse, RaceCard, RaceEvent, RaceResult } from './types.ts';

/** Bump whenever a change could alter the outcome of an existing seed. Stored with every result. */
export const ENGINE_VERSION = '1.0.0';

export const RACE_LENGTH = 1000;
const MAX_TICKS = 2000; // safety cap; real races finish in ~250–350 ticks

export type Conditions = RaceCard['conditions'];
/** Community actions per horse, aligned with the `horses` array index. */
export type Effects = { carrots: number[]; bells: number[] };

// ---- Tuning (balanced in the prototype; change only together with the balance test) ----
const BASE_SPEED = 3.4;
const SPEED_PER_POINT = 0.22;
const DAY_FORM_RANGE = 0.9; // a horse's good-day/bad-day swing (±0.45): controls the upset rate
const TICK_NOISE = 0.6; // ±0.3 per tick
const MUD = { loves: 0.25, hates: -0.3, neutral: -0.08 } as const;
const FATIGUE = {
  sprint: { start: 0.8, rate: 0.6 },
  mile: { start: 0.55, rate: 1.1 },
  marathon: { start: 0.35, rate: 1.5 },
} as const;
const STAMINA_CEILING = 5.5;
const CARROT_STAMINA = (carrots: number) => Math.min(1.5, 0.35 * Math.sqrt(Math.max(0, carrots)));
const STUMBLE_BASE = { nervousLoud: 0.0028, normal: 0.00015 } as const;
const STUMBLE_PER_BELL = (bells: number) => 0.0012 * Math.sqrt(Math.max(0, bells));
const STUMBLE_TICKS = 12;
const STUMBLE_SPEED = 0.35;
const MIN_SPEED = 0.8;

// ---- Seeded randomness ----

/** mulberry32: small, fast, good-quality 32-bit PRNG. Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a 32-bit hash: turns strings like "2026-12-01|t5_abc" into a stable seed. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Today's track conditions, derived only from the seed. 40% muddy, distances equal, 50% loud. */
export function conditionsFromSeed(seed: number): Conditions {
  const rand = mulberry32(hashString(`conditions:${seed}`));
  return {
    track: rand() < 0.4 ? 'muddy' : 'dry',
    dist: (['sprint', 'mile', 'marathon'] as const)[Math.floor(rand() * 3)],
    crowd: rand() < 0.5 ? 'loud' : 'quiet',
  };
}

// ---- Race ----

export function simulateRace(
  horses: readonly Horse[],
  conditions: Conditions,
  effects: Effects,
  seed: number
): RaceResult {
  const rand = mulberry32(seed);
  const n = horses.length;
  const fatigue = FATIGUE[conditions.dist];

  const pos = new Array<number>(n).fill(0);
  const stumbleLeft = new Array<number>(n).fill(0);
  const finishTime = new Array<number>(n).fill(Infinity);
  const dayForm = horses.map(() => (rand() - 0.5) * DAY_FORM_RANGE);
  const stamina = horses.map((h, i) => h.stamina + CARROT_STAMINA(effects.carrots[i] ?? 0));
  const stumbleChance = horses.map((h, i) => {
    const base = h.nerves === 'nervous' && conditions.crowd === 'loud' ? STUMBLE_BASE.nervousLoud : STUMBLE_BASE.normal;
    return base + STUMBLE_PER_BELL(effects.bells[i] ?? 0);
  });

  // frames[0] is the start line; frames[t] is the field after tick t. Event `t` indexes frames.
  const frames: number[][] = [pos.slice()];
  const events: RaceEvent[] = [{ t: 0, text: "The gates burst open and they're off!", highlight: true }];
  let leader = -1;
  let lastLeadCall = -Infinity;
  let stretchCalled = false;

  let t = 0;
  while (t < MAX_TICKS && finishTime.some((f) => f === Infinity)) {
    t++;
    for (let i = 0; i < n; i++) {
      if (finishTime[i] !== Infinity) continue;
      const h = horses[i];
      const progress = pos[i] / RACE_LENGTH;

      let v = BASE_SPEED + SPEED_PER_POINT * h.speed + dayForm[i];
      if (conditions.track === 'muddy') v += MUD[h.mud];
      if (progress > fatigue.start) v -= (progress - fatigue.start) * (STAMINA_CEILING - stamina[i]) * fatigue.rate;
      v += (rand() - 0.5) * TICK_NOISE;

      if (stumbleLeft[i] > 0) {
        v *= STUMBLE_SPEED;
        stumbleLeft[i]--;
      } else if (progress > 0.05 && progress < 0.95 && rand() < stumbleChance[i]) {
        stumbleLeft[i] = STUMBLE_TICKS;
        v *= STUMBLE_SPEED;
        events.push({ t, text: `${h.name} takes a bad step and stumbles!` });
      }

      v = Math.max(MIN_SPEED, v);
      if (pos[i] + v >= RACE_LENGTH) {
        // Fractional finish time: same-tick finishes are ranked fairly, never by array order.
        finishTime[i] = t - 1 + (RACE_LENGTH - pos[i]) / v;
        pos[i] = RACE_LENGTH;
      } else {
        pos[i] += v;
      }
    }

    // Commentary: lead changes (rate-limited) and one final-stretch call.
    const li = argmax(pos);
    if (t > 20 && li !== leader && finishTime[li] === Infinity && t - lastLeadCall > 25) {
      events.push({ t, text: leader < 0 ? `${horses[li].name} sets the early pace.` : `${horses[li].name} takes the lead!` });
      leader = li;
      lastLeadCall = t;
    }
    if (!stretchCalled && pos[li] > RACE_LENGTH * 0.8) {
      stretchCalled = true;
      const second = rankByPosition(pos).find((i) => i !== li)!;
      events.push({
        t,
        text: `Final stretch! ${horses[li].name} leads, ${horses[second].name} is closing!`,
        highlight: true,
      });
    }

    frames.push(pos.slice());
  }

  // Unfinished horses (only possible at the safety cap) rank behind finishers by distance covered.
  const indices = horses.map((_, i) => i);
  indices.sort((a, b) => finishTime[a] - finishTime[b] || pos[b] - pos[a] || a - b);
  const order = indices.map((i) => horses[i].id);

  const margin = marginText(finishTime[indices[1]] - finishTime[indices[0]]);
  const winTick = Math.min(frames.length - 1, Math.ceil(finishTime[indices[0]]));
  // The winner's call is the last line of commentary: drop anything said about stragglers afterwards.
  const commentary = events.filter((e) => e.t <= winTick).sort((a, b) => a.t - b.t);
  commentary.push({ t: winTick, text: `${horses[indices[0]].name} wins ${margin}!`, highlight: true });

  return { day: 0, engineVersion: ENGINE_VERSION, seed, order, margin, events: commentary, frames };
}

function marginText(gapTicks: number): string {
  if (!Number.isFinite(gapTicks)) return 'by a distance';
  if (gapTicks < 0.6) return 'by a nose';
  if (gapTicks < 2) return 'by a neck';
  if (gapTicks < 5) return 'by a length';
  return `by ${Math.round(gapTicks / 4)} lengths`;
}

function argmax(values: number[]): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
  return best;
}

function rankByPosition(values: number[]): number[] {
  return values.map((_, i) => i).sort((a, b) => values[b] - values[a]);
}

// ---- Odds model & scoring ----

/** Share of wins per horse over `runs` seeded simulations (index-aligned with `horses`). */
export function winChances(
  horses: readonly Horse[],
  conditions: Conditions,
  effects: Effects | null,
  seedBase: number,
  runs = 300
): number[] {
  const none: Effects = { carrots: horses.map(() => 0), bells: horses.map(() => 0) };
  const wins = new Array<number>(horses.length).fill(0);
  for (let k = 0; k < runs; k++) {
    const winnerId = simulateRace(horses, conditions, effects ?? none, (seedBase + k * 101) >>> 0).order[0];
    wins[horses.findIndex((h) => h.id === winnerId)]++;
  }
  return wins.map((w) => w / runs);
}

/** Pick shares from tip counts (index-aligned). All zeros when nobody has tipped. */
export function crowdShares(counts: readonly number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  return counts.map((c) => (total > 0 ? c / total : 0));
}

/**
 * Points for a tip. `place` is 0-based (0 = winner); `share` is the fraction of tipsters who
 * picked the same horse. Underdog winners pay more; points are never negative.
 */
export function pointsFor(place: number, share: number): number {
  if (place === 0) return 10 + Math.round(100 * (1 - Math.min(1, Math.max(0, share))));
  if (place === 1) return 20;
  if (place === 2) return 10;
  return 0;
}
