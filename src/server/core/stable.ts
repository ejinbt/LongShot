// src/server/core/stable.ts — Hay (earned-only currency) and the Stable Shop: daily cosmetics for the race horses.
// Every rule is enforced here; the client's copy is for display only. Cosmetics never touch the race engine.

import { redis } from '@devvit/web/server';
import { isOffensive } from '../../shared/profanity.ts';
import {
  ACCESSORY_BY_ID,
  NAME_CLAIM_COST_HAY,
  NAME_CLAIMS_ENABLED,
  STARTER_CHEST_HAY,
  STARTING_HAY,
  TIP_HAY,
  liveStreak,
  nextStreak,
  type AccessoryId,
} from '../../shared/stable.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';
import { count } from './stats.ts';

export type Slot = 'head' | 'neck' | 'hooves' | 'name';
const SLOTS: readonly Slot[] = ['head', 'neck', 'hooves', 'name'];

type Credit = { by: string };
export type HorseCustomization = {
  head?: Credit & { id: AccessoryId };
  neck?: Credit & { id: AccessoryId };
  hooves?: Credit & { id: AccessoryId };
  customName?: Credit & { name: string };
};

export type StableState = {
  hay: number;
  day: number;
  streak: number;
  horses: Record<number, HorseCustomization>;
  myClaimedNameDay?: number;
  myStyledHorseIds: number[];
  starterChestClaimed?: boolean;
};

/** Stored per slot. userId is private (only used to honour account deletion); never sent to clients. */
type StoredClaim = { id?: AccessoryId; name?: string; by: string; userId: string };

// ---------- Earning ----------

/** Adds Hay (or removes it, with a negative amount). New players start from STARTING_HAY. Returns the balance. */
async function addHay(userId: string, amount: number): Promise<number> {
  await redis.hSetNX(keys.hay, userId, String(STARTING_HAY));
  return redis.hIncrBy(keys.hay, userId, amount);
}

/** Records Hay earned on `day`, so a test reset can take exactly that back. */
async function earn(day: number, userId: string, amount: number): Promise<void> {
  if (amount <= 0 || userId.startsWith('testbot:')) return;
  await addHay(userId, amount);
  await redis.hIncrBy(keys.hayLog(day), userId, amount);
  await redis.expire(keys.hayLog(day), DAY_DATA_TTL_SECONDS);
}

/** Called once per player per day, right after their tip is stored (the tip itself is one-per-day). */
export async function onTipped(day: number, userId: string): Promise<void> {
  try {
    await earn(day, userId, TIP_HAY);
    const next = nextStreak(parseStreak(await redis.hGet(keys.streak, userId)), day);
    await redis.hSet(keys.streak, { [userId]: `${next.day}:${next.length}` });
  } catch (error) {
    console.error(`[stable] day ${day}: tip Hay failed`, error); // never fails the tip
  }
}

/** Podium Hay, awarded by runRace (which runs once per day). */
export async function awardRaceHay(day: number, awards: { userId: string; hay: number }[]): Promise<void> {
  for (const { userId, hay } of awards) {
    try {
      await earn(day, userId, hay);
    } catch (error) {
      console.error(`[stable] day ${day}: podium Hay failed for a player`, error);
    }
  }
}

/** TEST TOOL: free Hay for the moderator testing the shop. Not logged per day, so a race reset keeps it. */
export async function grantTestHay(userId: string, amount: number): Promise<number> {
  return addHay(userId, amount);
}

/**
 * One-time welcome chest bonus (100 Hay). Strictly unconditional (never tied to subscribing or external actions)
 * and atomic per userId via hSetNX.
 */
export async function claimStarterChest(day: number, userId: string): Promise<{ claimed: boolean; state: StableState }> {
  const created = await redis.hSetNX(keys.starterChest, userId, String(Date.now()));
  if (created === 1) {
    await addHay(userId, STARTER_CHEST_HAY);
    await count(day, 'starterChest');
  }
  return {
    claimed: created === 1,
    state: await getStable(day, userId),
  };
}

/** TEST TOOL (reset race): takes back the Hay earned on `day`. Spent Hay and cosmetics are left alone. */
export async function revokeDayHay(day: number): Promise<void> {
  const log = await redis.hGetAll(keys.hayLog(day));
  for (const [userId, amount] of Object.entries(log)) {
    const n = Number(amount) || 0;
    if (n > 0) await redis.hIncrBy(keys.hay, userId, -n);
  }
  await redis.del(keys.hayLog(day));
}

// ---------- Reading ----------

export async function getStable(day: number, userId: string | undefined): Promise<StableState> {
  const [claims, hay, streak, nameDay, styledHorse, starterClaim] = await Promise.all([
    redis.hGetAll(keys.stable(day)),
    userId ? redis.hGet(keys.hay, userId) : undefined,
    userId ? redis.hGet(keys.streak, userId) : undefined,
    userId ? redis.hGet(keys.nameDay, userId) : undefined,
    userId ? redis.hGet(keys.stylers(day), userId) : undefined,
    userId ? redis.hGet(keys.starterChest, userId) : undefined,
  ]);
  const horses: Record<number, HorseCustomization> = {};
  for (const [field, raw] of Object.entries(claims)) {
    const [horse, slot] = field.split(':');
    const horseId = Number(horse);
    const claim = parseClaim(raw);
    if (!claim || !Number.isInteger(horseId)) continue;
    const entry = (horses[horseId] ??= {});
    if (slot === 'name' && NAME_CLAIMS_ENABLED && claim.name && !isOffensive(claim.name)) entry.customName = { name: claim.name, by: claim.by };
    else if ((slot === 'head' || slot === 'neck' || slot === 'hooves') && claim.id) entry[slot] = { id: claim.id, by: claim.by };
  }
  const named = Number(nameDay);
  return {
    hay: userId ? (hay == null ? STARTING_HAY : Number(hay) || 0) : 0,
    day,
    streak: userId ? liveStreak(parseStreak(streak), day) : 0,
    horses,
    ...(Number.isInteger(named) && named >= 1 ? { myClaimedNameDay: named } : {}),
    myStyledHorseIds: styledHorse ? [Number(styledHorse)] : [],
    ...(userId ? { starterChestClaimed: Boolean(starterClaim) } : {}),
  };
}

/** Today's horse names: a claimed name (the claimer's username) replaces the horse's own for that race day. */
export async function displayNames(day: number): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  if (!NAME_CLAIMS_ENABLED) return names;
  for (const [field, raw] of Object.entries(await redis.hGetAll(keys.stable(day)))) {
    const [horse, slot] = field.split(':');
    const claim = parseClaim(raw);
    if (slot === 'name' && claim?.name && !isOffensive(claim.name)) names.set(Number(horse), claim.name);
  }
  return names;
}

// ---------- Spending ----------

export type ClaimRequest = { userId: string; username: string; day: number; horseId: number; slot: Slot; accessoryId?: string };
export type ClaimOutcome = { ok: true; state: StableState } | { ok: false; status: 400 | 409; error: string };

/**
 * Buys one cosmetic slot on one horse for `day`. Safe under double taps and two players at once:
 * the Hay is taken first (an atomic decrement, refunded if anything below fails), then the slot is
 * claimed with hSetNX, so exactly one player gets each slot and nobody pays for a slot they didn't get.
 */
export async function claimStable(req: ClaimRequest): Promise<ClaimOutcome> {
  const { userId, username, day, horseId, slot } = req;
  const by = `u/${username}`;
  const fail = (status: 400 | 409, error: string): ClaimOutcome => ({ ok: false, status, error });

  let cost: number;
  let claim: StoredClaim;
  const undo: (() => Promise<unknown>)[] = [];
  const rollback = async () => {
    for (const step of undo.reverse()) await step().catch((e) => console.error('[stable] rollback step failed', e));
  };

  if (slot === 'name' && !NAME_CLAIMS_ENABLED) return fail(400, 'Horse names are not for sale right now.');

  // Only the horse you tipped today: your styling and your name back your own pick (no mocking rivals).
  const tipped = tippedHorse(await redis.hGet(keys.tips(day), userId));
  if (tipped === null) return fail(409, 'Tip a horse first: you can style and name the horse you tipped.');
  if (tipped !== horseId) return fail(409, `You can only style or name the horse you tipped (#${tipped}).`);

  if (slot === 'name' && isOffensive(username)) return fail(400, "Your username can't go on a horse.");
  if (slot === 'name') {
    // One name claim per player per day, even with two taps at once.
    if (!(await redis.hSetNX(keys.namers(day), userId, String(horseId)))) {
      return fail(409, 'You have already claimed a horse name today.');
    }
    undo.push(() => redis.hDel(keys.namers(day), [userId]));
    cost = NAME_CLAIM_COST_HAY;
    claim = { name: username, by, userId }; // always the player's own username: no free text
  } else {
    const acc = req.accessoryId ? ACCESSORY_BY_ID[req.accessoryId as AccessoryId] : undefined;
    if (!acc || acc.slot !== slot) return fail(400, 'Unknown accessory for that slot.');
    // Remember the styled horse (always the tipped one) so the client can show it.
    if (await redis.hSetNX(keys.stylers(day), userId, String(horseId))) undo.push(() => redis.hDel(keys.stylers(day), [userId]));
    cost = acc.costHay;
    claim = { id: acc.id, by, userId };
  }

  const balance = await addHay(userId, -cost);
  undo.push(() => redis.hIncrBy(keys.hay, userId, cost));
  if (balance < 0) {
    await rollback();
    return fail(409, `You need ${-balance} more Hay.`);
  }

  const field = `${horseId}:${slot}`;
  if (!(await redis.hSetNX(keys.stable(day), field, JSON.stringify(claim)))) {
    await rollback();
    const taken = parseClaim(await redis.hGet(keys.stable(day), field));
    return fail(409, `Already claimed today${taken ? ` by ${taken.by}` : ''}.`);
  }

  if (slot === 'name') await redis.hSet(keys.nameDay, { [userId]: String(day) });
  await Promise.all(
    [keys.stable(day), keys.stylers(day), keys.namers(day)].map((k) => redis.expire(k, DAY_DATA_TTL_SECONDS))
  );
  await count(day, slot === 'name' ? 'named' : 'styled');
  await count(day, 'haySpent', cost);
  return { ok: true, state: await getStable(day, userId) };
}

export function isSlot(value: unknown): value is Slot {
  return typeof value === 'string' && (SLOTS as readonly string[]).includes(value);
}

// ---------- Privacy ----------

/** Removes a deleted account's Hay, streak and every cosmetic credit naming them (account deletion). */
export async function forgetStableUser(userId: string, days: number[]): Promise<void> {
  await redis.hDel(keys.hay, [userId]);
  await redis.hDel(keys.streak, [userId]);
  await redis.hDel(keys.nameDay, [userId]);
  await redis.hDel(keys.starterChest, [userId]);
  for (const day of days) {
    const claims = await redis.hGetAll(keys.stable(day));
    const theirs = Object.entries(claims)
      .filter(([, raw]) => parseClaim(raw)?.userId === userId)
      .map(([field]) => field);
    if (theirs.length > 0) await redis.hDel(keys.stable(day), theirs);
    for (const key of [keys.stylers(day), keys.namers(day), keys.hayLog(day)]) await redis.hDel(key, [userId]);
  }
}

// ---------- helpers ----------

function parseStreak(raw: string | null | undefined): { day: number; length: number } | null {
  const [day, length] = String(raw ?? '').split(':').map(Number);
  return Number.isInteger(day) && Number.isInteger(length) && day >= 1 && length >= 1 ? { day, length } : null;
}

/** Horse id of a stored tip, or null. */
function tippedHorse(raw: string | null | undefined): number | null {
  if (!raw) return null;
  try {
    const id = Number((JSON.parse(raw) as { horseId?: unknown }).horseId);
    return Number.isInteger(id) ? id : null;
  } catch {
    return null;
  }
}

function parseClaim(raw: string | null | undefined): StoredClaim | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as StoredClaim;
    return typeof c.by === 'string' && typeof c.userId === 'string' ? c : null;
  } catch {
    return null;
  }
}
