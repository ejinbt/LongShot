// src/server/core/race.ts — Runs a day's race exactly once: recount tips, simulate, store, award points.
// Used by the 00:00 UTC scheduler job (step 3) and the moderator "Run this race now (test)" menu item.

import { redis } from '@devvit/web/server';
import type { Horse, RaceResult, Tip } from '../../shared/types.ts';
import { crowdShares, pointsFor, simulateRace } from '../../shared/engine.ts';
import { podiumHay } from '../../shared/stable.ts';
import { callRace } from '../../shared/commentary.ts';
import { explainRace } from '../../shared/why.ts';
import { displayNames } from './stable.ts';
import { awardRaceHay, revokeDayHay } from './stable.ts';
import { parseTip } from '../../shared/tip.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';
import { SHARP_MIN_RACES, sharpScore } from '../../shared/sharpest.ts';
import { ensureCard } from './card.ts';
import { deleteResultsComment } from './comments.ts';
import { refreshFlairs } from './flair.ts';
import { describeTuning, getTuning } from './tuning.ts';

const CLAIM_TIMEOUT_MS = 2 * 60 * 1000;
const FORM_HISTORY = 30; // real results kept per horse (only the last FORM_LENGTH are shown)

export type RaceRun = { result: RaceResult; ran: boolean };

/**
 * Runs `day`'s race if it hasn't run yet and returns the stored result.
 * Safe to call any number of times, concurrently: only one call ever simulates and awards points.
 * Returns null if another request is running it right now.
 */
export async function runRace(day: number, now: number): Promise<RaceRun | null> {
  const stored = await redis.get(keys.result(day));
  if (stored) return { result: JSON.parse(stored) as RaceResult, ran: false };

  const claimed = await redis.hSetNX(keys.raceClaims, String(day), String(now));
  if (!claimed) {
    const since = Number(await redis.hGet(keys.raceClaims, String(day)));
    if (!(now - since > CLAIM_TIMEOUT_MS)) return null;
    await redis.hSet(keys.raceClaims, { [String(day)]: String(now) });
  }

  try {
    const raced = await redis.get(keys.result(day));
    if (raced) return { result: JSON.parse(raced) as RaceResult, ran: false };

    const card = await ensureCard(day, now);

    // Recount from the tips themselves (the live counters are display-only and could drift).
    const tips = parseTips(await redis.hGetAll(keys.tips(day)));
    const index = new Map(card.horses.map((h, i) => [h.id, i] as const));
    const counts = card.horses.map(() => 0);
    const carrots = card.horses.map(() => 0);
    const bells = card.horses.map(() => 0);
    for (const { tip } of tips) {
      counts[index.get(tip.horseId)!]++;
      if (tip.action) (tip.action.kind === 'carrot' ? carrots : bells)[index.get(tip.action.horseId)!]++;
    }

    const tuning = await getTuning();
    const sim = simulateRace(card.horses, card.conditions, { carrots, bells, players: tips.length }, card.seed, tuning);
    // The race call: today's (claimed) names, real form history, and no lines repeated from the last 3 days.
    const names = await displayNames(day);
    const named = card.horses.map((h) => ({ ...h, name: names.get(h.id) ?? h.name }));
    const call = callRace(sim, {
      horses: named,
      conditions: card.conditions,
      shares: crowdShares(counts),
      bells,
      players: tips.length,
      history: await raceHistories(card.horses),
      recent: await recentLines(day),
    });
    // "Why it happened": true lines, the crowd's effect measured by re-running the same seed without it.
    const why = explainRace(sim, { horses: named, conditions: card.conditions, effects: { carrots, bells, players: tips.length }, seed: card.seed, tuning, tips: counts });
    const result: RaceResult = { ...sim, events: call.events, day, tuning: describeTuning(tuning), ...(why.length ? { why } : {}) };
    await redis.hSet(keys.recentLines, { [String(day)]: JSON.stringify(call.used) });

    // Store the result FIRST: once it exists the card reads "finished" and new tips are refused.
    await redis.set(keys.result(day), JSON.stringify(result));
    await redis.expire(keys.result(day), DAY_DATA_TTL_SECONDS);

    await awardPoints(day, tips, result.order, crowdShares(counts), card.horses.map((h) => h.id));
    await recordForm(card.horses, result.order);
    await refreshFlairs(tips.map((t) => t.userId));

    return { result, ran: true };
  } finally {
    await redis.hDel(keys.raceClaims, [String(day)]);
  }
}

/**
 * TEST TOOL: puts a race day back to "open, nobody has tipped". Reverses everything runRace did
 * (points, season score, horse form) so re-running the day never double-counts. Keeps the card and post.
 */
export async function resetRace(day: number): Promise<{ hadResult: boolean; tips: number }> {
  const resultJson = await redis.get(keys.result(day));
  const tipCount = await redis.hLen(keys.tips(day));

  if (resultJson) {
    const result = JSON.parse(resultJson) as RaceResult;
    const tips = parseTips(await redis.hGetAll(keys.tips(day)));
    const points = await redis.hGetAll(keys.dayPoints(day));
    for (const { userId, tip } of tips) {
      const pts = Number(points[userId]) || 0;
      const races = await redis.hIncrBy(keys.userStats(userId), 'races', -1);
      if (result.order[0] === tip.horseId) await redis.hIncrBy(keys.userStats(userId), 'winners', -1);
      if (result.order.indexOf(tip.horseId) <= 2) await redis.hIncrBy(keys.userStats(userId), 'top3', -1);
      if (pts > 0) await redis.hIncrBy(keys.userStats(userId), 'points', -pts);
      await redis.zIncrBy(keys.season, userId, -pts);
      await updateSharpest(userId);
      // Nobody stays on the standings with zero races after a reset.
      if (races <= 0) await redis.zRem(keys.season, [userId]);
    }
    // Remove this race's entries from the form histories (they were the last ones appended).
    const card = await ensureCard(day, Date.now());
    for (const { key, entry } of formEntries(card.horses, result.order)) {
      const history = parseNumbers(await redis.get(key));
      if (history.at(-1) === entry) history.pop();
      await redis.set(key, JSON.stringify(history));
    }
  }

  await deleteResultsComment(day);
  await redis.hDel(keys.recentLines, [String(day)]);
  await revokeDayHay(day); // tip + podium Hay of this day (re-tipping earns it again)
  await redis.del(
    keys.result(day),
    keys.tips(day),
    keys.counts(day),
    keys.carrots(day),
    keys.bells(day),
    keys.dayPoints(day),
    keys.takes(day),
    keys.watched(day),
    keys.stats(day), // a reset day starts its usage counts again (re-tips would double count)
    keys.visitors(day)
  );
  await redis.hDel(keys.raceClaims, [String(day)]);
  return { hadResult: Boolean(resultJson), tips: tipCount };
}

type StoredTip = { userId: string; tip: Tip; name?: string };

function parseTips(hash: Record<string, string>): StoredTip[] {
  const out: StoredTip[] = [];
  for (const [userId, raw] of Object.entries(hash)) {
    try {
      const value = JSON.parse(raw) as { name?: unknown };
      const tip = parseTip(value);
      if (tip) out.push({ userId, tip, name: typeof value.name === 'string' ? value.name : undefined });
    } catch {
      // A corrupt record can't break the race; it just earns nothing.
    }
  }
  return out;
}

async function awardPoints(
  day: number,
  tips: StoredTip[],
  order: number[],
  shares: number[],
  horseIds: number[]
): Promise<void> {
  const shareOf = new Map(horseIds.map((id, i) => [id, shares[i]] as const));
  const points: Record<string, string> = {};
  const hay: { userId: string; hay: number }[] = [];

  for (const { userId, tip, name } of tips) {
    const place = order.indexOf(tip.horseId);
    const pts = pointsFor(place, shareOf.get(tip.horseId) ?? 0);
    points[userId] = String(pts);
    hay.push({ userId, hay: podiumHay(place, pts) });

    // Single-command atomic increments: no read-modify-write, safe without a transaction.
    await redis.hIncrBy(keys.userStats(userId), 'races', 1);
    if (place === 0) await redis.hIncrBy(keys.userStats(userId), 'winners', 1);
    if (place >= 0 && place <= 2) await redis.hIncrBy(keys.userStats(userId), 'top3', 1);
    if (pts > 0) await redis.hIncrBy(keys.userStats(userId), 'points', pts);
    await redis.zIncrBy(keys.season, userId, pts);
    await updateSharpest(userId);
    if (name) await redis.hSet(keys.userNames, { [userId]: name });
  }

  if (tips.length > 0) {
    await redis.hSet(keys.dayPoints(day), points);
    await redis.expire(keys.dayPoints(day), DAY_DATA_TTL_SECONDS);
  }
  await awardRaceHay(day, hay);
}

/** Keeps the "sharpest tipsters" standings (top-3 rate, SHARP_MIN_RACES+ races) in step with userStats. */
async function updateSharpest(userId: string): Promise<void> {
  const stats = await redis.hGetAll(keys.userStats(userId));
  const races = Number(stats.races) || 0;
  if (races < SHARP_MIN_RACES) {
    await redis.zRem(keys.sharpest, [userId]);
    return;
  }
  await redis.zAdd(keys.sharpest, { member: userId, score: sharpScore(Number(stats.top3) || 0, Number(stats.points) || 0, races) });
}

/**
 * What one race adds to the form histories: each runner's place under its own identity (a guest's id, never
 * the lane it ran in), and 0 for each regular who sat the race out, so the regulars stay aligned race by race.
 */
function formEntries(horses: readonly Horse[], order: readonly number[]): { key: string; entry: number }[] {
  return horses.flatMap((h) => {
    const place = order.indexOf(h.id) + 1;
    return h.guest
      ? [{ key: keys.guestForm(h.guest), entry: place }, { key: keys.form(h.id), entry: 0 }]
      : [{ key: keys.form(h.id), entry: place }];
  });
}

async function recordForm(horses: readonly Horse[], order: number[]): Promise<void> {
  for (const { key, entry } of formEntries(horses, order)) {
    const history = parseNumbers(await redis.get(key));
    history.push(entry);
    await redis.set(key, JSON.stringify(history.slice(-FORM_HISTORY)));
  }
}

/** Storyline histories for today's field: the regulars aligned by race (0 = sat out); guests have none. */
async function raceHistories(horses: readonly Horse[]): Promise<number[][]> {
  const regular = await Promise.all(horses.map(async (h) => (h.guest ? null : parseNumbers(await redis.get(keys.form(h.id))))));
  const aligned = alignHistories(regular.filter((r): r is number[] => r !== null));
  let i = 0;
  return regular.map((r) => (r === null ? [] : aligned[i++]));
}

/** Commentary line ids used on the 3 race days before `day`. */
async function recentLines(day: number): Promise<string[]> {
  const days = [day - 1, day - 2, day - 3].filter((d) => d >= 1).map(String);
  if (days.length === 0) return [];
  const raw = await redis.hMGet(keys.recentLines, days);
  return raw.flatMap((r) => {
    try {
      const ids: unknown = JSON.parse(r ?? '[]');
      return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
}

/** Form histories line up race by race from the newest end; trim all to the shortest so they stay aligned. */
function alignHistories(histories: number[][]): number[][] {
  const len = Math.min(...histories.map((h) => h.length));
  return histories.map((h) => h.slice(h.length - len));
}

function parseNumbers(value: string | null | undefined): number[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}
