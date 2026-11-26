// src/shared/forecast.ts — Tomorrow's race forecast, published a day ahead so players can plan.
// Honest by construction ("calibrated"): when the forecast says a track is 70% likely, that track
// really happens about 70% of the time. Deterministic per day, so everyone sees the same forecast.

import type { Distance, Track } from './types.ts';
import { conditionsFromSeed, hashString, mulberry32 } from './engine.ts';

export type Forecast = {
  day: number;
  /** Most likely first; chances add up to 1. */
  track: { track: Track; chance: number }[];
  dist: { dist: Distance; chance: number }[];
};

const TRACKS: readonly Track[] = ['dry', 'muddy', 'snow', 'night'];
const TRACK_BASE: Record<Track, number> = { dry: 0.4, muddy: 0.25, snow: 0.15, night: 0.2 }; // = conditionsFromSeed
const DISTS: readonly Distance[] = ['sprint', 'mile', 'marathon'];

/** Confidence range of the top call. Lower = harder to read tomorrow. */
const TRACK_CONFIDENCE: [number, number] = [0.55, 0.85];
const DIST_CONFIDENCE: [number, number] = [0.5, 0.8];

/** Forecast for the race whose seed is `seed` (the forecast never reveals the seed or the crowd). */
export function forecastFor(day: number, seed: number): Forecast {
  const actual = conditionsFromSeed(seed);
  const rand = mulberry32(hashString(`forecast:${seed}`));
  return {
    day,
    track: calibrated(rand, TRACKS, actual.track, TRACK_CONFIDENCE, (t) => TRACK_BASE[t]).map(([track, chance]) => ({ track, chance })),
    dist: calibrated(rand, DISTS, actual.dist, DIST_CONFIDENCE, () => 1).map(([dist, chance]) => ({ dist, chance })),
  };
}

/**
 * Picks a confidence c. With probability c the top call is the real outcome, otherwise it's another
 * option (by base rate). The top call gets c; the rest share 1 − c by base rate. So over many days the
 * top call comes true c of the time: the numbers mean what they say.
 */
function calibrated<T extends string>(
  rand: () => number,
  options: readonly T[],
  actual: T,
  [lo, hi]: [number, number],
  base: (option: T) => number
): [T, number][] {
  const confidence = lo + rand() * (hi - lo);
  let top = actual;
  if (rand() >= confidence) {
    const others = options.filter((o) => o !== actual);
    let r = rand() * others.reduce((sum, o) => sum + base(o), 0);
    top = others.find((o) => (r -= base(o)) <= 0) ?? others[others.length - 1];
  }
  const rest = options.filter((o) => o !== top);
  const restBase = rest.reduce((sum, o) => sum + base(o), 0);
  const raw: [T, number][] = [[top, confidence], ...rest.map((o) => [o, ((1 - confidence) * base(o)) / restBase] as [T, number])];
  // Whole percentages that still add up to exactly 100.
  const pct = raw.map(([o, p]) => [o, Math.round(p * 100)] as [T, number]);
  pct[0][1] += 100 - pct.reduce((sum, [, p]) => sum + p, 0);
  return pct.sort((a, b) => b[1] - a[1]).map(([o, p]) => [o, p / 100]);
}
