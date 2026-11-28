// src/server/core/bots.ts — TEST TOOL: fake tipsters so we can see a busy race without real players.
// Bots store tips exactly like /api/tip does, so the race, points and leaderboard treat them as players.
// Each bot has a persona (see botBrain.ts) and sees the tips placed before it. Remove the menu item (and these
// files) before submission.

import { redis } from '@devvit/web/server';
import { winChances } from '../../shared/engine.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';
import { cardStatus, ensureCard } from './card.ts';
import { getTuning } from './tuning.ts';
import { botTip, PERSONA_NAME, personaOf } from './botBrain.ts';

/** The same bots come back every day, so they build up a season on the leaderboard. */
export const BOT_POOL = 50;
export const BOTS_PER_CLICK = 20;

export async function addTestBots(day: number, now: number): Promise<{ added: number; total: number } | 'closed'> {
  const card = await ensureCard(day, now);
  const hasResult = (await redis.exists(keys.result(day))) > 0;
  if (cardStatus(card, hasResult, now) !== 'open') return 'closed';

  const chances = winChances(card.horses, card.conditions, null, Math.floor(Math.random() * 2 ** 31), 200, await getTuning());
  const stored = await redis.hGetAll(keys.counts(day));
  const counts = card.horses.map((h) => Number(stored[String(h.id)] ?? 0));

  let added = 0;
  for (let i = 1; i <= BOT_POOL && added < BOTS_PER_CLICK; i++) {
    const n = String(i).padStart(2, '0');
    const persona = personaOf(i);
    const tip = botTip(persona, { horses: card.horses, conditions: card.conditions, chances, counts }, Math.random);
    const record = { ...tip, at: now, name: `${PERSONA_NAME[persona]}${n}` };
    if (!(await redis.hSetNX(keys.tips(day), `testbot:${n}`, JSON.stringify(record)))) continue; // already tipped

    await redis.hIncrBy(keys.counts(day), String(tip.horseId), 1);
    counts[card.horses.findIndex((h) => h.id === tip.horseId)]++;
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
