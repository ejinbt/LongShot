// src/shared/engine.ts — Deterministic race engine shared by server (authoritative) and client (mock replay).
// Same inputs + same seed => identical race on every device. No Math.random(), no Date, no I/O.
// Tuning comes from the balanced prototype (5,000-race check): see src/shared/engine.test.ts.

import type { CrowdImpact, Fit, Horse, RaceCard, RaceEvent, RaceResult, Track } from './types.ts';
import { buildReplay } from './replay.ts';

/** Bump whenever a change could alter the outcome of an existing seed. Stored with every result. */
export const ENGINE_VERSION = '1.5.0'; // 1.5: a loud crowd hurts nervous horses about twice as much (win rate 15% -> 8%); 1.4: closer finishes (differences between horses count half per tick, the going counts in full), stronger carrots/bells; 1.3: bells mostly cause short hesitations, carrot calls from ¼ length; 1.2: medium crowd strength by default; 1.1: snow/night, share-based carrots & bells

export const RACE_LENGTH = 1000;
const MAX_TICKS = 2000; // safety cap; real races finish in ~250–350 ticks

export type Conditions = RaceCard['conditions'];
/**
 * Community actions per horse, aligned with the `horses` array index.
 * `players` = number of tipsters that day (each tip carries at most one action). If omitted,
 * it is assumed to be the total number of actions.
 */
export type Effects = { carrots: number[]; bells: number[]; players?: number };

// ---- Tuning (balanced in the prototype; change only together with the balance test) ----
const BASE_SPEED = 3.4;
const SPEED_PER_POINT = 0.22;
const TICK_NOISE = 0.6; // ±0.3 per tick
/**
 * Track surfaces. `speed` is added per tick by the horse's fit; `fatigue` multiplies the
 * distance fatigue rate; `stumble` multiplies the stumble chance by fit.
 * Dry is the neutral baseline. Snow drains stamina; night punishes horses that hate the lights.
 */
// `speedScale` multiplies the per-point speed advantage: snow is slippery, so raw pace matters less.
const SURFACE: Record<Track, { fit: 'mud' | 'snow' | 'night' | null; speed: Record<Fit, number>; speedScale: number; fatigue: number; stumble: Record<Fit, number> }> = {
  dry: { fit: null, speed: { loves: 0, hates: 0, neutral: 0 }, speedScale: 1, fatigue: 1, stumble: { loves: 1, hates: 1, neutral: 1 } },
  muddy: { fit: 'mud', speed: { loves: 0.21, hates: -0.3, neutral: -0.08 }, speedScale: 1, fatigue: 1, stumble: { loves: 1, hates: 1, neutral: 1 } },
  snow: { fit: 'snow', speed: { loves: 0.12, hates: -0.25, neutral: -0.04 }, speedScale: 0.55, fatigue: 1.1, stumble: { loves: 0.8, hates: 1.8, neutral: 1.2 } },
  night: { fit: 'night', speed: { loves: 0.1, hates: -0.18, neutral: 0.02 }, speedScale: 0.85, fatigue: 1, stumble: { loves: 0.7, hates: 2, neutral: 1 } },
};
const FATIGUE = {
  sprint: { start: 0.8, rate: 0.6 },
  mile: { start: 0.55, rate: 1.1 },
  marathon: { start: 0.35, rate: 1.5 },
} as const;
const STAMINA_CEILING = 5.5;
/**
 * Closer finishes (1.4): every difference between horses (stats, luck, tiring, carrots) counts this much per tick,
 * while the per-tick noise stays. Who wins is about as likely as before, but the gaps are about halved.
 * The going (loves/hates today's track) is NOT compressed, so the horse that suits the day really is the one to beat.
 */
const COMPRESS = 0.5;
const STUMBLE_BASE = { nervousLoud: 0.006, normal: 0.00015 } as const;
/**
 * Carrots and bells work on a horse's SHARE of the day's players, not raw counts, so a big post
 * can't max out every horse (carrots) or break one (bells). With few players the effect is damped
 * (confidence = players / (players + DAMPING)), so one person in a quiet subreddit can't swing a race.
 */

/**
 * The game-feel knobs we're still deciding on. A moderator can switch presets live ("Game tuning (test)"),
 * so DEFAULT_TUNING must stay the shipped values: the balance tests run against it.
 */
export type Tuning = {
  /** A horse's good-day/bad-day swing (0.9 = ±0.45). Higher = more upsets, form matters less. */
  luck: number;
  /** Players needed for actions to reach half strength (confidence = players / (players + damping)). */
  damping: number;
  /** Extra stamina if (nearly) every player carrots the same horse. */
  carrot: number;
  /**
   * Bell strength if (nearly) every player bells the same horse. Split in the engine into a small extra
   * chance of a big stumble (BELL_STUMBLE_SHARE) and a bigger chance of a short hesitation (BELL_HESITATE_PER_BELL).
   */
  bell: number;
};

export const TUNING_PRESETS = {
  current: { luck: 0.9, damping: 20, carrot: 1.5, bell: 0.004 },
  medium: { luck: 0.9, damping: 10, carrot: 4.5, bell: 0.011 },
  strong: { luck: 0.9, damping: 10, carrot: 4, bell: 0.012 },
  chaos: { luck: 1.4, damping: 10, carrot: 3, bell: 0.008 },
} as const satisfies Record<string, Tuning>;
export type TuningPreset = keyof typeof TUNING_PRESETS;

// Chosen 28 Nov 2026 (engine 1.4) from `npm run sim`: the favourite wins ~47%, each horse 15-19% overall, a horse
// that loves the going wins ~79% of those days, all-20 carrots carry the weakest horse ~23%, all-20 bells: favourite still wins ~28%.
export const DEFAULT_TUNING: Tuning = TUNING_PRESETS.medium;

/** Safe ranges, so a typo in the moderator form can't break races. */
export const TUNING_LIMITS: Record<keyof Tuning, [number, number]> = {
  luck: [0, 3],
  damping: [0, 200],
  carrot: [0, 10],
  bell: [0, 0.05],
};
const STUMBLE_TICKS = 12;
/** Part of the bell's strength that goes to big stumbles; the rest of the bell is hesitations. */
const BELL_STUMBLE_SHARE = 0.175;
/** Hesitation chance per tick = bell strength × this (at full share). */
const BELL_HESITATE_PER_BELL = 10;
/** A hesitation: a short loss of stride (about a quarter length), each one shown with a 🔔. */
const HESITATE_TICKS = 4;
const HESITATE_SPEED = 0.88;
/** Ticks between two hesitations of the same horse, at least. */
const HESITATE_GAP = 20;
const STUMBLE_SPEED = 0.35;
const MIN_SPEED = 0.8;
/** Race units in one horse length (margins: ~4 ticks a length at ~4 units a tick). */
/** Crowd shares are measured against at least this many players, so a tiny crowd can't act like a unanimous one. */
const MIN_CROWD = 5;
const LENGTH_UNITS = 16;
/** A 🥕 pops once carrots have saved this much ground, then again after each further length (at most MAX_CARROT_CALLS). */
const CARROT_CALL_LENGTHS = 0.25;
const MAX_CARROT_CALLS = 3;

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

/**
 * Today's track conditions, derived only from the seed.
 * Track: 40% dry, 25% muddy, 15% snow, 20% night. Distances equal. Crowd 50% loud.
 */
export function conditionsFromSeed(seed: number): Conditions {
  const rand = mulberry32(hashString(`conditions:${seed}`));
  const t = rand();
  return {
    track: t < 0.4 ? 'dry' : t < 0.65 ? 'muddy' : t < 0.8 ? 'snow' : 'night',
    dist: (['sprint', 'mile', 'marathon'] as const)[Math.floor(rand() * 3)],
    crowd: rand() < 0.5 ? 'loud' : 'quiet',
  };
}

// ---- Race ----

export function simulateRace(
  horses: readonly Horse[],
  conditions: Conditions,
  effects: Effects,
  seed: number,
  tuning: Tuning = DEFAULT_TUNING
): RaceResult {
  const rand = mulberry32(seed);
  const n = horses.length;
  const surface = SURFACE[conditions.track] ?? SURFACE.dry;
  const fatigue = FATIGUE[conditions.dist];
  const fatigueRate = fatigue.rate * surface.fatigue;
  const fitOf = (h: Horse): Fit => (surface.fit ? (h[surface.fit] ?? 'neutral') : 'neutral');

  // Action shares: fraction of the day's players who carroted / belled each horse, damped when few played.
  const totalActions = sum(effects.carrots) + sum(effects.bells);
  const players = Math.max(effects.players ?? totalActions, totalActions, 0);
  const confidence = players > 0 ? players / (players + tuning.damping) : 0;
  // Shares are taken of at least MIN_CROWD players: one lone player is 1/5 of a crowd, not all of it.
  const shareOf = (count: number | undefined) => (players > 0 ? clamp01((count ?? 0) / Math.max(players, MIN_CROWD)) : 0);

  const pos = new Array<number>(n).fill(0);
  const stumbleLeft = new Array<number>(n).fill(0);
  const finishTime = new Array<number>(n).fill(Infinity);
  const dayForm = horses.map(() => (rand() - 0.5) * tuning.luck);
  const speedBonus = horses.map((h) => surface.speed[fitOf(h)]);
  const carrotBonus = horses.map((_, i) => tuning.carrot * shareOf(effects.carrots[i]) * confidence);
  const stamina = horses.map((h, i) => h.stamina + carrotBonus[i]);
  const baseStumble = horses.map((h) => {
    const base = h.nerves === 'nervous' && conditions.crowd === 'loud' ? STUMBLE_BASE.nervousLoud : STUMBLE_BASE.normal;
    return base * surface.stumble[fitOf(h)];
  });
  const bellPower = horses.map((_, i) => tuning.bell * shareOf(effects.bells[i]) * confidence);
  const stumbleChance = horses.map((_, i) => baseStumble[i] + bellPower[i] * BELL_STUMBLE_SHARE);
  const hesitateChance = bellPower.map((b) => b * BELL_HESITATE_PER_BELL);
  // Crowd impact tracking: observation only, never changes the race (no extra random draws).
  const carrotSaved = new Array<number>(n).fill(0);
  const carrotCalls = new Array<number>(n).fill(0);
  const bellStumbles = new Array<number>(n).fill(0);
  const bellHesitations = new Array<number>(n).fill(0);
  const hesitateLeft = new Array<number>(n).fill(0);
  const lastHesitation = new Array<number>(n).fill(-Infinity);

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

      let v = BASE_SPEED + SPEED_PER_POINT * 3 + COMPRESS * (SPEED_PER_POINT * surface.speedScale * (h.speed - 3) + dayForm[i]) + speedBonus[i];
      if (progress > fatigue.start) {
        v -= COMPRESS * (progress - fatigue.start) * (STAMINA_CEILING - stamina[i]) * fatigueRate;
        if (carrotBonus[i] > 0) {
          carrotSaved[i] += COMPRESS * (progress - fatigue.start) * carrotBonus[i] * fatigueRate;
          // Pops only when the carrots have really kept this horse faster: ¼ length saved, then each further length.
          const next = (CARROT_CALL_LENGTHS + carrotCalls[i]) * LENGTH_UNITS;
          if (carrotCalls[i] < MAX_CARROT_CALLS && carrotSaved[i] >= next) {
            carrotCalls[i]++;
            events.push({ t, text: `🥕 Carrot power! ${h.name} keeps going strong!`, highlight: true, kind: 'carrot', effect: 'boost', horseId: h.id });
          }
        }
      }
      v += (rand() - 0.5) * TICK_NOISE;

      if (stumbleLeft[i] > 0) {
        v *= STUMBLE_SPEED;
        stumbleLeft[i]--;
      } else if (hesitateLeft[i] > 0) {
        v *= HESITATE_SPEED;
        hesitateLeft[i]--;
      } else if (progress > 0.05 && progress < 0.95) {
        // One roll per tick, as always (so a horse nobody belled runs exactly as before):
        // [its own stumble][bell stumble][bell hesitation][nothing].
        const roll = rand();
        const canHesitate = t - lastHesitation[i] >= HESITATE_GAP;
        if (roll < stumbleChance[i]) {
          stumbleLeft[i] = STUMBLE_TICKS;
          v *= STUMBLE_SPEED;
          if (roll >= baseStumble[i]) {
            bellStumbles[i]++;
            events.push({ t, text: `🔔 The bell rings out! ${h.name} spooks and stumbles!`, highlight: true, kind: 'bell', effect: 'stumble', horseId: h.id });
          } else {
            events.push({ t, text: `${h.name} takes a bad step and stumbles!`, horseId: h.id });
          }
        } else if (canHesitate && roll < stumbleChance[i] + hesitateChance[i]) {
          hesitateLeft[i] = HESITATE_TICKS - 1;
          lastHesitation[i] = t;
          v *= HESITATE_SPEED;
          bellHesitations[i]++;
          events.push({ t, text: `🔔 ${h.name} hears the bell and hesitates!`, kind: 'bell', effect: 'hesitate', horseId: h.id });
        }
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

  // Presentation only (speed, phases, photo, margin words): never changes the race.
  const replay = buildReplay({
    frames,
    events,
    horseIds: horses.map((h) => h.id),
    carrots: horses.map((_, i) => effects.carrots[i] ?? 0),
    bells: horses.map((_, i) => effects.bells[i] ?? 0),
    finishTimes: finishTime,
  });
  const margin = n > 1 ? `by ${replay.margin.text}` : marginText(Infinity);
  const winTick = Math.min(frames.length - 1, Math.ceil(finishTime[indices[0]]));
  // The winner's call is the last line of commentary: drop anything said about stragglers afterwards.
  const commentary = events.filter((e) => e.t <= winTick).sort((a, b) => a.t - b.t);
  commentary.push({ t: winTick, text: `${horses[indices[0]].name} wins ${margin}!`, highlight: true });

  const crowdImpact: CrowdImpact[] = horses
    .map((h, i) => ({
      horseId: h.id,
      carrotLengths: Math.round((10 * carrotSaved[i]) / LENGTH_UNITS) / 10,
      bellStumbles: bellStumbles[i],
      bellHesitations: bellHesitations[i],
      acted: (effects.carrots[i] ?? 0) > 0 || (effects.bells[i] ?? 0) > 0,
    }))
    .filter((x) => x.acted)
    .map(({ acted: _acted, ...x }) => x);

  return { day: 0, engineVersion: ENGINE_VERSION, seed, order, margin, events: commentary, frames, crowdImpact, replay };
}

function marginText(gapTicks: number): string {
  if (!Number.isFinite(gapTicks)) return 'by a distance';
  if (gapTicks < 0.6) return 'by a nose';
  if (gapTicks < 2) return 'by a neck';
  if (gapTicks < 5) return 'by a length';
  return `by ${Math.round(gapTicks / 4)} lengths`;
}

function sum(values: readonly number[]): number {
  return values.reduce((a, b) => a + (Number.isFinite(b) && b > 0 ? b : 0), 0);
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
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
  runs = 300,
  tuning: Tuning = DEFAULT_TUNING
): number[] {
  const none: Effects = { carrots: horses.map(() => 0), bells: horses.map(() => 0) };
  const wins = new Array<number>(horses.length).fill(0);
  for (let k = 0; k < runs; k++) {
    const winnerId = simulateRace(horses, conditions, effects ?? none, (seedBase + k * 101) >>> 0, tuning).order[0];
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
  // A winner always beats 2nd place (30 vs 20), even when everyone picked it; a lone pick still earns 110.
  if (place === 0) return 30 + Math.round(80 * (1 - Math.min(1, Math.max(0, share))));
  if (place === 1) return 20;
  if (place === 2) return 10;
  return 0;
}
