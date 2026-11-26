// src/server/core/bots.ts — TEST TOOL: fake tipsters so we can see a busy race without real players.
// Bots store tips exactly like /api/tip does, so the race, points and leaderboard treat them as players.
// Remove the menu item (and this file) before submission.

import { redis } from '@devvit/web/server';
import type { Tip } from '../../shared/types.ts';
import { winChances } from '../../shared/engine.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';
import { cardStatus, ensureCard } from './card.ts';
import { getTuning } from './tuning.ts';

/** The same bots come back every day, so they build up a season on the leaderboard. */
export const BOT_POOL = 50;
export const BOTS_PER_CLICK = 20;

export async function addTestBots(day: number, now: number): Promise<{ added: number; total: number } | 'closed'> {
  const card = await ensureCard(day, now);
  const hasResult = (await redis.exists(keys.result(day))) > 0;
  if (cardStatus(card, hasResult, now) !== 'open') return 'closed';

  // Bots mostly follow the form guide, like a real crowd: chance of picking a horse ~ its win chance, plus noise.
  const chances = winChances(card.horses, card.conditions, null, Math.floor(Math.random() * 2 ** 31), 200, await getTuning());
  const weights = chances.map((p) => p + 0.05);
  const ids = card.horses.map((h) => h.id);

  let added = 0;
  for (let i = 1; i <= BOT_POOL && added < BOTS_PER_CLICK; i++) {
    const n = String(i).padStart(2, '0');
    const tip = randomTip(ids, weights);
    const record = { ...tip, at: now, name: `TestBot${n}` };
    if (!(await redis.hSetNX(keys.tips(day), `testbot:${n}`, JSON.stringify(record)))) continue; // already tipped

    await redis.hIncrBy(keys.counts(day), String(tip.horseId), 1);
    if (tip.action) {
      await redis.hIncrBy(tip.action.kind === 'carrot' ? keys.carrots(day) : keys.bells(day), String(tip.action.horseId), 1);
    }
    added++;
  }

  for (const k of [keys.tips(day), keys.counts(day), keys.carrots(day), keys.bells(day)]) {
    await redis.expire(k, DAY_DATA_TTL_SECONDS);
  }
  return { added, total: await redis.hLen(keys.tips(day)) };
}

function randomTip(ids: number[], weights: number[]): Tip {
  const horseId = pick(ids, weights);
  const roll = Math.random();
  if (roll < 0.35) return { horseId, action: { kind: 'carrot', horseId } }; // feed your own pick
  if (roll < 0.55) {
    const rivals = ids.filter((id) => id !== horseId);
    const rivalWeights = rivals.map((id) => weights[ids.indexOf(id)]); // ring the bell at a fancied rival
    return { horseId, action: { kind: 'bell', horseId: pick(rivals, rivalWeights) } };
  }
  return { horseId };
}

function pick(items: number[], weights: number[]): number {
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}
