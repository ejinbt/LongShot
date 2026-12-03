// src/server/core/horseSetup.ts — The moderator's horse setup (name, coat, rider colour; looks only, stats are
// locked), stored per slot. Saved any time; used from the next race card created (today's card is frozen). When a
// slot's name changes, it's a new horse: its form history starts again, so storylines never credit it with another horse's wins.

import { redis } from '@devvit/web/server';
import { ROSTER } from '../../shared/roster.ts';
import { buildOf, DEFAULT_BUILD, type HorseSetup } from '../../shared/builds.ts';
import { keys } from './keys.ts';

const APPLIED = 'derby:horseSetupApplied'; // horseId -> identity the current form history belongs to

export async function getSetups(): Promise<Record<number, HorseSetup | undefined>> {
  const raw = await redis.hGetAll(keys.horseSetup);
  const out: Record<number, HorseSetup | undefined> = {};
  for (const h of ROSTER) {
    try {
      out[h.id] = raw[String(h.id)] ? (JSON.parse(raw[String(h.id)]) as HorseSetup) : undefined;
    } catch {
      out[h.id] = undefined;
    }
  }
  return out;
}

export async function saveSetup(horseId: number, setup: HorseSetup | null): Promise<void> {
  if (setup) await redis.hSet(keys.horseSetup, { [String(horseId)]: JSON.stringify(setup) });
  else await redis.hDel(keys.horseSetup, [String(horseId)]);
}

const identity = (horseId: number, setup?: HorseSetup) => {
  const base = ROSTER.find((h) => h.id === horseId)!;
  return `${setup?.name ?? base.name}|${buildOf(horseId, setup).id}`;
};

/** Called when a new card is made: a slot whose name or build changed gets a fresh form history. */
export async function startNewHorses(setups: Record<number, HorseSetup | undefined>): Promise<number[]> {
  const applied = await redis.hGetAll(APPLIED);
  const fresh: number[] = [];
  for (const h of ROSTER) {
    const now = identity(h.id, setups[h.id]);
    const before = applied[String(h.id)] ?? `${h.name}|${DEFAULT_BUILD[h.id]}`;
    if (now === before) continue;
    await redis.del(keys.form(h.id));
    await redis.hSet(APPLIED, { [String(h.id)]: now });
    fresh.push(h.id);
  }
  return fresh;
}

/**
 * Back to the original horses: every slot's setup is removed, and each slot's form history is marked as
 * belonging to its original horse (so the next card doesn't wipe it as a "new horse").
 */
export async function clearAllSetups(): Promise<void> {
  await redis.del(keys.horseSetup);
  await redis.hSet(APPLIED, Object.fromEntries(ROSTER.map((h) => [String(h.id), identity(h.id)])));
}

/** Restart: forget which identities the (deleted) form histories belonged to. The setup itself is kept. */
export const forgetApplied = () => redis.del(APPLIED);
