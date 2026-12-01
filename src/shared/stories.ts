// src/shared/stories.ts — Storylines a race can carry (streaks, droughts, rivalries, crowd heroics).
// Pure: everything comes from the race result and the history passed in. Used by the race call (tag line),
// and later by headlines and the "why it happened" card.

import type { Horse, RaceCard, RaceResult } from './types.ts';

export type StoryFlag =
  | { kind: 'crowdCarried'; horseId: number }
  | { kind: 'lightlyBacked'; horseId: number }
  | { kind: 'mostBelled'; horseId: number }
  | { kind: 'streak'; horseId: number; n: number }
  | { kind: 'drought'; horseId: number; n: number }
  | { kind: 'specialist'; horseId: number; track: 'muddy' | 'snow' | 'night' }
  | { kind: 'rival'; horseId: number; rivalId: number; wins: number; losses: number }
  | { kind: 'favourite'; horseId: number };

export type StoryContext = {
  horses: readonly Horse[];
  conditions: RaceCard['conditions'];
  /** Share of tipsters per horse index (0..1). */
  shares: number[];
  bells: number[];
  players: number;
  /** Finishing places per horse index from earlier races, oldest first, all the same length (aligned by race).
   * 0 = sat that race out; guests have []. */
  history: number[][];
};

/** Players needed before "the crowd backed it / didn't" means anything. */
const MIN_PLAYERS = 5;
const DROUGHT_RACES = 5;
const RIVAL_MIN_MEETINGS = 4;

/** The winner's storylines, most important first. */
export function storyFlags(result: Pick<RaceResult, 'order' | 'crowdImpact' | 'replay'>, ctx: StoryContext): StoryFlag[] {
  const winnerId = result.order[0];
  const w = ctx.horses.findIndex((h) => h.id === winnerId);
  if (w < 0) return [];
  const flags: StoryFlag[] = [];
  const margin = result.replay?.margin.lengths ?? Infinity;

  const carried = result.crowdImpact?.find((c) => c.horseId === winnerId);
  if (carried && carried.carrotLengths > 0 && carried.carrotLengths >= margin) flags.push({ kind: 'crowdCarried', horseId: winnerId });

  if (ctx.players >= MIN_PLAYERS && ctx.shares[w] <= 0.1) flags.push({ kind: 'lightlyBacked', horseId: winnerId });

  if ((ctx.bells[w] ?? 0) > 0 && ctx.bells[w] === Math.max(...ctx.bells)) flags.push({ kind: 'mostBelled', horseId: winnerId });

  const past = (ctx.history[w] ?? []).filter((p) => p > 0);
  let streak = 0;
  for (let i = past.length - 1; i >= 0 && past[i] === 1; i--) streak++;
  if (streak >= 1) flags.push({ kind: 'streak', horseId: winnerId, n: streak + 1 });

  const lastWin = past.lastIndexOf(1);
  const since = lastWin < 0 ? past.length : past.length - 1 - lastWin;
  if (since >= DROUGHT_RACES) flags.push({ kind: 'drought', horseId: winnerId, n: since });

  const track = ctx.conditions.track;
  if (track !== 'dry') {
    const fit = track === 'muddy' ? ctx.horses[w].mud : ctx.horses[w][track];
    if (fit === 'loves') flags.push({ kind: 'specialist', horseId: winnerId, track });
  }

  const secondId = result.order[1];
  const s = ctx.horses.findIndex((h) => h.id === secondId);
  if (s >= 0) {
    const a = ctx.history[w] ?? [];
    const b = ctx.history[s] ?? [];
    const len = Math.min(a.length, b.length);
    let wins = 1; // today
    let losses = 0;
    for (let i = 1; i <= len; i++) {
      const pa = a[a.length - i];
      const pb = b[b.length - i];
      if (!pa || !pb) continue; // one of them sat this race out
      if (pa < pb) wins++;
      else if (pb < pa) losses++;
    }
    if (wins + losses >= RIVAL_MIN_MEETINGS && Math.abs(wins - losses) <= 2) {
      flags.push({ kind: 'rival', horseId: winnerId, rivalId: secondId, wins, losses });
    }
  }

  if (ctx.players >= MIN_PLAYERS && ctx.shares[w] > 0 && ctx.shares[w] === Math.max(...ctx.shares)) {
    flags.push({ kind: 'favourite', horseId: winnerId });
  }
  return flags;
}
