// src/server/core/card.ts — Which race day it is, and the frozen race card for that day.

import { context, redis } from '@devvit/web/server';
import type { Horse, RaceCard } from '../../shared/types.ts';
import { closesAt, dateForDay, dayNumber, utcDate } from '../../shared/day.ts';
import { conditionsFromSeed, hashString } from '../../shared/engine.ts';
import { FORM_LENGTH, ROSTER } from '../../shared/roster.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';

/** Card as stored in Redis. `seed` never leaves the server before the race. */
export type StoredCard = Omit<RaceCard, 'status' | 'myTip'> & { seed: number };

/** Launch date of this subreddit's derby. The first caller sets it; everyone then reads the same value. */
export async function getLaunchDate(now: number): Promise<string> {
  const existing = await redis.get(keys.launchDate); // one read on every call after the first
  if (existing) return existing;
  await redis.set(keys.launchDate, utcDate(now), { nx: true });
  return (await redis.get(keys.launchDate)) ?? utcDate(now);
}

/**
 * The race day this request is about. A race post carries its own day in postData
 * (so old posts keep showing their own race); otherwise it's today's UTC day.
 */
export async function resolveDay(now: number): Promise<number> {
  const fromPost = (context.postData as { day?: unknown } | undefined)?.day;
  if (typeof fromPost === 'number' && Number.isInteger(fromPost) && fromPost >= 1) return fromPost;
  return Math.max(1, dayNumber(await getLaunchDate(now), utcDate(now)));
}

/** A race day's date and private seed. Pure: works for days whose card doesn't exist yet (forecasts). */
export async function seedForDay(day: number, now: number): Promise<{ date: string; seed: number }> {
  const date = dateForDay(await getLaunchDate(now), day);
  // The day number is part of the seed, so two race days can never share a race (even on one test date).
  return { date, seed: hashString(`${date}|${context.subredditId}|${day}`) };
}

/** Returns the day's card, creating it exactly once (concurrent callers converge on one card). */
export async function ensureCard(day: number, now: number): Promise<StoredCard> {
  const existing = await redis.get(keys.card(day));
  if (existing) return JSON.parse(existing) as StoredCard;

  const { date, seed } = await seedForDay(day, now);
  const card: StoredCard = {
    day,
    dateUtc: date,
    conditions: conditionsFromSeed(seed),
    horses: await horsesWithForm(),
    closesAt: closesAt(date),
    seed,
  };

  await redis.set(keys.card(day), JSON.stringify(card), { nx: true });
  await redis.expire(keys.card(day), DAY_DATA_TTL_SECONDS);
  // Re-read: if another request created the card first, everyone uses that one.
  const stored = await redis.get(keys.card(day));
  return stored ? (JSON.parse(stored) as StoredCard) : card;
}

async function horsesWithForm(): Promise<Horse[]> {
  const raw = await redis.mGet(ROSTER.map((h) => keys.form(h.id)));
  return ROSTER.map(({ startForm, ...horse }, i) => {
    const real = parseForm(raw[i]);
    return { ...horse, form: [...startForm, ...real].slice(-FORM_LENGTH) };
  });
}

function parseForm(value: string | null | undefined): number[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

export function cardStatus(card: StoredCard, hasResult: boolean, now: number): RaceCard['status'] {
  if (hasResult) return 'finished';
  return now >= card.closesAt ? 'closed' : 'open';
}

/** The public view of a card: no seed. */
export function publicCard(card: StoredCard, status: RaceCard['status']): RaceCard {
  const { seed: _seed, ...rest } = card;
  return { ...rest, status };
}
