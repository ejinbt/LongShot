// src/server/core/card.ts — Which race day it is, and the frozen race card for that day.

import { context, redis } from '@devvit/web/server';
import type { Horse, RaceCard } from '../../shared/types.ts';
import { closesAt, dateForDay, dayNumber, utcDate } from '../../shared/day.ts';
import { conditionsFromSeed, hashString } from '../../shared/engine.ts';
import { FORM_LENGTH, ROSTER } from '../../shared/roster.ts';
import { headlines, moods } from '../../shared/paddock.ts';
import { setUpField } from '../../shared/builds.ts';
import { GUESTS } from '../../shared/guests.ts';
import { isOffensive } from '../../shared/profanity.ts';
import { pickField, RECENT_DAYS } from '../../shared/rotation.ts';
import { clearAllSetups, getSetups, startNewHorses } from './horseSetup.ts';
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
  if (existing) return scrubCard(JSON.parse(existing) as StoredCard);

  const { date, seed } = await seedForDay(day, now);
  const conditions = conditionsFromSeed(seed);
  const { horses: base, history } = await horsesWithForm(day, conditions, seed);
  // Paddock flavour, frozen with the card: true storylines from real results, and how today suits each horse.
  const mood = moods(base, conditions, seed);
  const horses = base.map((h, i) => ({ ...h, mood: mood[i] }));
  const stories = headlines(horses, conditions, history, seed);
  const card: StoredCard = {
    day,
    dateUtc: date,
    conditions,
    horses,
    closesAt: closesAt(date),
    ...(stories.length ? { headlines: stories } : {}),
    seed,
  };

  const created = await redis.set(keys.card(day), JSON.stringify(card), { nx: true });
  if (created) console.log(`[card] day ${day}: headlines ${JSON.stringify(card.headlines ?? [])}; moods ${JSON.stringify(horses.map((h) => `${h.name}: ${h.mood}`))}`);
  await redis.expire(keys.card(day), DAY_DATA_TTL_SECONDS);
  // Re-read: if another request created the card first, everyone uses that one.
  const stored = await redis.get(keys.card(day));
  return stored ? (JSON.parse(stored) as StoredCard) : card;
}

/**
 * Moderator reset: every horse goes back to its original name and looks, from today's race if it hasn't run.
 * Today's card is fixed in place (same lanes, guests, stats and seed), so tips already made stay valid.
 * Returns the names that changed on today's card (old -> original), or null if today's race has already run.
 */
export async function restoreOriginalHorses(day: number): Promise<[string, string][] | null> {
  await clearAllSetups();
  if (await redis.get(keys.result(day))) return null;
  const raw = await redis.get(keys.card(day));
  if (!raw) return [];
  const card = JSON.parse(raw) as StoredCard;
  const originals = setUpField({});
  const swaps: [string, string][] = [];
  const horses = card.horses.map((h) => {
    if (h.guest) return h;
    const { startForm, ...look } = originals[h.id - 1];
    const renamed = h.name !== look.name;
    if (renamed) swaps.push([h.name, look.name]);
    const { eyeColor: _e, eyeStyle: _s, bootColor: _b, ...rest } = h;
    return {
      ...rest,
      ...look,
      // A renamed horse raced as a new horse with no backstory form; the original gets its own back.
      form: renamed ? [...startForm, ...h.form].slice(-FORM_LENGTH) : h.form,
      ...(h.mood ? { mood: h.mood } : {}),
    };
  });
  const swap = (text: string) => swaps.reduce((t, [from, to]) => t.split(from).join(to), text);
  const fixed: StoredCard = {
    ...card,
    horses: horses.map((h) => (h.mood ? { ...h, mood: swap(h.mood) } : h)),
    ...(card.headlines ? { headlines: card.headlines.map(swap) } : {}),
  };
  await redis.set(keys.card(day), JSON.stringify(fixed));
  await redis.expire(keys.card(day), DAY_DATA_TTL_SECONDS);
  console.log(`[horses] reset to originals; day ${day} card: ${swaps.map(([a, b]) => `${a} -> ${b}`).join(', ') || 'looks only'}`);
  return swaps;
}

/**
 * A card saved with a blocked horse name (from before the word filter): each such regular gets its slot's own
 * name back, in the runners and the headlines, and the fixed card is saved so every later read gets it.
 */
async function scrubCard(card: StoredCard): Promise<StoredCard> {
  const swaps: [string, string][] = [];
  const horses = card.horses.map((h) => {
    if (!isOffensive(h.name)) return h;
    const fallback = (h.guest ? GUESTS.find((g) => g.guest === h.guest)?.name : undefined) ?? ROSTER.find((r) => r.id === h.id)?.name ?? `Horse ${h.id}`;
    swaps.push([h.name, fallback]);
    return { ...h, name: fallback };
  });
  if (!swaps.length) return card;
  const swap = (text: string) => swaps.reduce((t, [bad, good]) => t.split(bad).join(good), text);
  const fixed: StoredCard = {
    ...card,
    horses,
    ...(card.headlines ? { headlines: card.headlines.map(swap) } : {}),
  };
  await redis.set(keys.card(card.day), JSON.stringify(fixed));
  await redis.expire(keys.card(card.day), DAY_DATA_TTL_SECONDS);
  console.log(`[card] day ${card.day}: replaced ${swaps.length} blocked horse name(s)`);
  return fixed;
}

/** Today's six runners with their shown form, plus REAL results aligned by race (for storylines). */
// The regulars are the moderator's setup (names, colours, builds), read when the card is made. Then two guests
// take the lanes of two regulars for the day (rotation.ts), chosen for the most open race in today's conditions.
async function horsesWithForm(day: number, conditions: StoredCard['conditions'], seed: number): Promise<{ horses: Horse[]; history: number[][] }> {
  const setups = await getSetups();
  const fresh = await startNewHorses(setups);
  if (fresh.length) console.log(`[card] new horses in slots ${fresh.join(',')}: form starts again`);
  const raw = await redis.mGet(ROSTER.map((h) => keys.form(h.id)));
  const real = ROSTER.map((_, i) => parseForm(raw[i])); // 0 = sat that race out
  const regulars = setUpField(setups).map(({ startForm, ...horse }, i) => ({ ...horse, form: [...startForm, ...real[i].filter((p) => p > 0)].slice(-FORM_LENGTH) }));

  const guestRaw = await redis.mGet(GUESTS.map((g) => keys.guestForm(g.guest)));
  const guestForm = Object.fromEntries(GUESTS.map((g, i) => [g.guest, parseForm(guestRaw[i]).slice(-FORM_LENGTH)]));
  const recent = await recentCards(day);
  const field = pickField({
    regulars,
    conditions,
    seed,
    protectedLanes: ROSTER.filter((h) => setups[h.id]).map((h) => h.id),
    recentGuests: recent.flatMap((c) => c.horses.flatMap((h) => (h.guest ? [h.guest] : []))),
    benchedYesterday: recent[0]?.day === day - 1 ? recent[0].horses.filter((h) => h.guest).map((h) => h.id) : [],
    guestForm,
  });
  console.log(`[card] day ${day}: guests ${field.guests.map((g) => `${g.guest} in lane ${g.lane}`).join(', ')} (openness ${field.spread.toFixed(2)})`);

  // Storylines compare horses race by race, so only the regulars (one entry per race, 0 when out) are aligned.
  const len = Math.min(...real.map((r) => r.length));
  const history = field.horses.map((h) => (h.guest ? [] : real[h.id - 1].slice(real[h.id - 1].length - len)));
  return { horses: field.horses, history };
}

/** The cards of the RECENT_DAYS days before `day` that exist, newest first. */
async function recentCards(day: number): Promise<StoredCard[]> {
  const days = Array.from({ length: RECENT_DAYS }, (_, i) => day - 1 - i).filter((d) => d >= 1);
  const raw = days.length ? await redis.mGet(days.map((d) => keys.card(d))) : [];
  return raw.flatMap((r) => {
    try {
      return r ? [JSON.parse(r) as StoredCard] : [];
    } catch {
      return [];
    }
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
