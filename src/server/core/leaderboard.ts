// src/server/core/leaderboard.ts — Season standings and horse records, read from data runRace already keeps.

import { redis } from '@devvit/web/server';
import type { Leaderboard } from '../../shared/types.ts';
import { HORSE_IDS } from '../../shared/roster.ts';
import { GUESTS } from '../../shared/guests.ts';
import { keys } from './keys.ts';
import { setUpField } from '../../shared/builds.ts';
import { getSetups } from './horseSetup.ts';
import { SHARP_MIN_RACES, hitRate, perRace } from '../../shared/sharpest.ts';

/** How many players the standings show. */
export const LEADERBOARD_SIZE = 10;

export async function getLeaderboard(userId: string | undefined): Promise<Leaderboard> {
  const [top, me, horses, sharpest] = await Promise.all([topPlayers(), myStanding(userId), horseRecords(), sharpestPlayers()]);
  return { season: top, ...(me ? { me } : {}), horses, sharpest, sharpMinRaces: SHARP_MIN_RACES };
}

async function topPlayers(): Promise<Leaderboard['season']> {
  // reverse: index 0 is the highest score (Redis ZREVRANGE), the same order myStanding ranks by.
  const rows = await redis.zRange(keys.season, 0, LEADERBOARD_SIZE - 1, { by: 'rank', reverse: true });
  return Promise.all(
    rows.map(async ({ member, score }) => {
      const [name, winners] = await Promise.all([
        redis.hGet(keys.userNames, member),
        redis.hGet(keys.userStats(member), 'winners'),
      ]);
      return { user: name ?? 'unknown', points: Math.max(0, Math.round(score)), winners: Number(winners) || 0 };
    })
  );
}

/** The caller's 1-based rank, matching their position in topPlayers (ties keep Redis's order). */
async function myStanding(userId: string | undefined): Promise<Leaderboard['me']> {
  if (!userId) return undefined;
  const [score, ascRank, size] = await Promise.all([
    redis.zScore(keys.season, userId),
    redis.zRank(keys.season, userId),
    redis.zCard(keys.season),
  ]);
  if (score === undefined || ascRank === undefined) return undefined; // hasn't raced yet
  const [stats, sharpAsc, sharpSize, user] = await Promise.all([
    redis.hGetAll(keys.userStats(userId)),
    redis.zRank(keys.sharpest, userId),
    redis.zCard(keys.sharpest),
    redis.hGet(keys.userNames, userId),
  ]);
  const races = Number(stats.races) || 0;
  return {
    ...(user ? { user } : {}),
    rank: size - ascRank,
    points: Math.max(0, Math.round(score)),
    races,
    top3: Number(stats.top3) || 0,
    hitRate: hitRate(Number(stats.top3) || 0, races),
    perRace: perRace(Math.max(0, score), races),
    ...(sharpAsc !== undefined ? { sharpRank: sharpSize - sharpAsc } : {}),
  };
}

/** Top players by top-3 rate (SHARP_MIN_RACES+ races). */
async function sharpestPlayers(): Promise<NonNullable<Leaderboard['sharpest']>> {
  const rows = await redis.zRange(keys.sharpest, 0, LEADERBOARD_SIZE - 1, { by: 'rank', reverse: true });
  return Promise.all(
    rows.map(async ({ member }) => {
      const [name, stats] = await Promise.all([redis.hGet(keys.userNames, member), redis.hGetAll(keys.userStats(member))]);
      const races = Number(stats.races) || 0;
      const top3 = Number(stats.top3) || 0;
      return { user: name ?? 'unknown', hitRate: hitRate(top3, races), top3, races, perRace: perRace(Number(stats.points) || 0, races) };
    })
  );
}

/** How many horses Top Runners shows (the 6 regulars plus every guest that has raced, best first). */
export const TOP_RUNNERS_SIZE = 10;

/** Wins and top-3 finishes per horse, counted from its real form history: the regulars and every guest that has raced. */
async function horseRecords(): Promise<Leaderboard['horses']> {
  const field = setUpField(await getSetups());
  const tally = (places: number[]) => ({
    wins: places.filter((p) => p === 1).length,
    top3: places.filter((p) => p <= 3).length,
    races: places.length,
  });
  const [regulars, guests] = await Promise.all([
    Promise.all(HORSE_IDS.map(async (horseId) => ({
      horseId,
      name: field.find((h) => h.id === horseId)?.name,
      ...tally(parsePlaces(await redis.get(keys.form(horseId)))),
    }))),
    Promise.all(GUESTS.map(async (g) => ({
      horseId: 0,
      name: g.name,
      guest: g.guest,
      silk: g.silk,
      ...tally(parsePlaces(await redis.get(keys.guestForm(g.guest)))),
    }))),
  ]);
  return [...regulars, ...guests.filter((g) => g.races > 0)]
    .sort((a, b) => b.wins - a.wins || b.top3 - a.top3 || a.races - b.races || (a.name ?? '').localeCompare(b.name ?? ''))
    .slice(0, TOP_RUNNERS_SIZE);
}

function parsePlaces(value: string | null | undefined): number[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((n): n is number => Number.isInteger(n) && n >= 1) : [];
  } catch {
    return [];
  }
}
