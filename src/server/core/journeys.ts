// src/server/core/journeys.ts — Devvit Journeys: tells Reddit when a player starts and finishes a race day, so
// completions show in the app's analytics (and, once Reddit allowlists the app, the Games tab).
// One journey per player per race day: starts when they lock in a tip, ends when they see the result.
// Server-side only (the client needs no change). Every call is best effort: a telemetry failure never
// fails a tip or a result. Reddit drops events until the app is allowlisted; the log shows the status.

import { redis } from '@devvit/web/server';
import { telemetry } from '@devvit/analytics/server/reddit';
import type { RaceResult, Tip } from '../../shared/types.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';

type Receipt = { receipt?: { status?: string; message?: string } };

/** Log anything other than a recorded event, so playtest shows why (not allowlisted, playtest, ...). */
function check(step: string, res: Receipt): void {
  const status = res.receipt?.status ?? 'NO_RECEIPT';
  if (status !== 'JOURNEY_RECEIPT_VALID') console.log(`[journey] ${step}: ${status} ${res.receipt?.message ?? ''}`.trim());
}

/** The player locked in today's tip: start their journey, halfway there, plus the carrot or bell. */
export async function journeyTipped(day: number, userId: string, tip: Tip): Promise<void> {
  try {
    const start = await telemetry.startJourney();
    check('start', start);
    const journeyId = start.journeyId;
    if (!journeyId) return;
    await redis.hSet(keys.journeys(day), { [userId]: journeyId });
    await redis.expire(keys.journeys(day), DAY_DATA_TTL_SECONDS);
    check('progress', await telemetry.journeyProgress({ journeyId, progress: 0.5, action: 'tip_locked', actionDetails: '' }));
    if (tip.action) check('interaction', await telemetry.journeyInteraction({ journeyId, action: tip.action.kind, actionDetails: '' }));
  } catch (error) {
    console.error('[journey] tip failed:', error);
  }
}

/** The player saw the result (watched or skipped the replay): complete. Win = their horse made the top 3. */
export async function journeyFinished(day: number, userId: string): Promise<void> {
  try {
    const journeyId = await redis.hGet(keys.journeys(day), userId);
    if (!journeyId) return; // tipped before Journeys existed, or start failed
    const [tipJson, resultJson, points] = await Promise.all([
      redis.hGet(keys.tips(day), userId),
      redis.get(keys.result(day)),
      redis.hGet(keys.dayPoints(day), userId),
    ]);
    const horseId = tipJson ? (JSON.parse(tipJson) as Tip).horseId : 0;
    const order = resultJson ? (JSON.parse(resultJson) as RaceResult).order : [];
    const place = order.indexOf(horseId) + 1;
    const win = place >= 1 && place <= 3;
    check('end', await telemetry.endJourney({ journeyId, complete: true, game: { win, score: Number(points) || 0 } }));
    await redis.hDel(keys.journeys(day), [userId]);
  } catch (error) {
    console.error('[journey] finish failed:', error);
  }
}
