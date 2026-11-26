// src/server/core/leaderboard.ts — Season standings and horse records, read from data runRace already keeps.

import { redis } from '@devvit/web/server';
import type { Leaderboard } from '../../shared/types.ts';
import { HORSE_IDS } from '../../shared/roster.ts';
import { keys } from './keys.ts';

/** How many players the standings show. */
export const LEADERBOARD_SIZE = 10;

export async function getLeaderboard(userId: string | undefined): Promise<Leaderboard> {
  const [top, me, horses] = await Promise.all([topPlayers(), myStanding(userId), horseRecords()]);
  return { season: top, ...(me ? { me } : {}), horses };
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
  return { rank: size - ascRank, points: Math.max(0, Math.round(score)) };
}

/** Wins and top-3 finishes per horse, counted from its real form history. */
async function horseRecords(): Promise<Leaderboard['horses']> {
  const records = await Promise.all(
    HORSE_IDS.map(async (horseId) => {
      const places = parsePlaces(await redis.get(keys.form(horseId)));
      return {
        horseId,
        wins: places.filter((p) => p === 1).length,
        top3: places.filter((p) => p <= 3).length,
      };
    })
  );
  return records.sort((a, b) => b.wins - a.wins || b.top3 - a.top3 || a.horseId - b.horseId);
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
