// src/server/core/daily.ts — The daily heartbeat. A cron task calls this every few minutes; each call
// catches up on whatever is due, so a late, missed or doubled run never loses or repeats a race:
//   1. every race whose tips have closed (00:00 UTC) and hasn't run yet is run, exactly once (runRace),
//   2. every finished race gets its stickied results comment (ensureResultsComment, exactly once),
//   3. today's race post exists (ensureRacePost, exactly once).

import { redis } from '@devvit/web/server';
import { cardStatus, resolveDay, type StoredCard } from './card.ts';
import { ensureResultsComment } from './comments.ts';
import { keys } from './keys.ts';
import { ensureRacePost, getLatestDay } from './post.ts';
import { runRace } from './race.ts';
import { sweepDeletedAccounts } from './privacy.ts';

/** How far back to look for unfinished business (well past any outage we'd plausibly have). */
const CATCH_UP_DAYS = 7;

export type DailyReport = {
  ran: number[];
  commented: number[];
  post: string;
  forgotten: number;
  errors: string[];
  /** What the job saw (for the "Run daily job now" test tool; not logged every tick). */
  seen?: { today: number; latest: number; days: string[] };
};

export async function dailyTick(now: number): Promise<DailyReport> {
  const report: DailyReport = { ran: [], commented: [], post: 'unchanged', forgotten: 0, errors: [] };
  const today = await resolveDay(now);
  const latest = Math.max(today, await getLatestDay());
  const seen = { today, latest, days: [] as string[] };
  report.seen = seen;

  for (let day = Math.max(1, latest - CATCH_UP_DAYS); day <= latest; day++) {
    try {
      // Only days that already have a card (a post was made for them): never invent races.
      const cardJson = await redis.get(keys.card(day));
      if (!cardJson) {
        seen.days.push(`${day}: no card`);
        continue;
      }
      const card = JSON.parse(cardJson) as StoredCard;
      const hasResult = (await redis.exists(keys.result(day))) > 0;

      seen.days.push(`${day}: ${hasResult ? 'finished' : `${cardStatus(card, false, now)} (closes ${new Date(card.closesAt).toISOString().slice(0, 16)})`}`);
      if (!hasResult) {
        if (cardStatus(card, false, now) !== 'closed') continue; // still open: tips until 00:00 UTC
        const run = await runRace(day, now);
        if (run?.ran) report.ran.push(day);
        if (!run) continue; // another call is running it right now; next tick finishes the job
      }

      if (!(await redis.exists(keys.resultComment(day)))) {
        if (await ensureResultsComment(day, now)) report.commented.push(day);
      }
    } catch (error) {
      // One bad day must not block the others (or today's post).
      report.errors.push(`day ${day}: ${error instanceof Error ? error.message : String(error)}`);
      console.error(`[daily] day ${day} failed`, error);
    }
  }

  try {
    // A moderator deleted today's post: respect that until they create one from the menu.
    if (await redis.exists(keys.postRemoved(today))) return finish(report);
    const post = await ensureRacePost(today, now);
    report.post = post ? (post.created ? `created day ${today} ${post.postId}` : 'unchanged') : 'being created';
  } catch (error) {
    report.errors.push(`post day ${today}: ${error instanceof Error ? error.message : String(error)}`);
    console.error(`[daily] post for day ${today} failed`, error);
  }

  return finish(report);
}

async function finish(report: DailyReport): Promise<DailyReport> {
  try {
    report.forgotten = (await sweepDeletedAccounts()).length; // Devvit Rules: forget deleted accounts
  } catch (error) {
    report.errors.push(`account sweep: ${error instanceof Error ? error.message : String(error)}`);
    console.error('[daily] account sweep failed', error);
  }

  return report;
}
