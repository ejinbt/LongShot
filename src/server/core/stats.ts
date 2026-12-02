// src/server/core/stats.ts — Anonymous daily usage counts (no usernames, no tip contents in the counts).
// One small hash per race day, kept 30 days like all per-day data. Counting can never break a request:
// every write is awaited (so it isn't lost when the request ends) but swallows and logs its own errors.

import { redis } from '@devvit/web/server';
import { utcDate } from '../../shared/day.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';

export type StatField =
  | 'opens' // /api/today calls (every post open, including logged out)
  | 'visitors' // distinct logged-in players who opened that day's race
  | 'tips'
  | 'carrots'
  | 'bells'
  | 'noAction' // tips with no carrot or bell
  | 'replayWatched' // finished the replay
  | 'replaySkipped' // tapped "Skip to results"
  | 'resultsSeen' // marked watched without saying how (older clients)
  | 'shares'
  | 'takes' // pre-race takes posted
  | 'joins' // players who joined the subreddit with the game's Join button
  | 'flairOn'
  | 'flairOff'
  | 'styled' // accessories bought in the Stable Shop
  | 'named' // horse-name claims
  | 'starterChest' // one-time 100 Hay welcome chest claims
  | 'haySpent';

export const STAT_FIELDS: StatField[] = [
  'opens', 'visitors', 'tips', 'carrots', 'bells', 'noAction',
  'replayWatched', 'replaySkipped', 'resultsSeen', 'shares', 'takes', 'joins', 'flairOn', 'flairOff',
  'styled', 'named', 'starterChest', 'haySpent',
];

/** Adds to one of `day`'s counters. Never throws. */
export async function count(day: number, field: StatField, by = 1): Promise<void> {
  try {
    await redis.hIncrBy(keys.stats(day), field, by);
    await redis.expire(keys.stats(day), DAY_DATA_TTL_SECONDS);
  } catch (error) {
    console.error(`[stats] day ${day} ${field}`, error);
  }
}

/** Counts a player once per race day. The visitor list holds only ids and expires with the day. */
export async function countVisitor(day: number, userId: string): Promise<void> {
  try {
    if (await redis.hSetNX(keys.visitors(day), userId, '1')) {
      await redis.expire(keys.visitors(day), DAY_DATA_TTL_SECONDS);
      await count(day, 'visitors');
    }
  } catch (error) {
    console.error(`[stats] day ${day} visitor`, error);
  }
}

/** Server errors per UTC date (from app.onError). Never throws. */
export async function countError(now: number): Promise<void> {
  const key = keys.errors(utcDate(now));
  try {
    await redis.incrBy(key, 1);
    await redis.expire(key, DAY_DATA_TTL_SECONDS);
  } catch {
    // Already handling an error; never fail the error response over a counter.
  }
}

export async function getDayStats(day: number): Promise<Record<StatField, number>> {
  const raw = await redis.hGetAll(keys.stats(day));
  return Object.fromEntries(STAT_FIELDS.map((f) => [f, Number(raw[f]) || 0])) as Record<StatField, number>;
}

export async function getErrors(date: string): Promise<number> {
  return Number(await redis.get(keys.errors(date))) || 0;
}
