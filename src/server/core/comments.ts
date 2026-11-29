// src/server/core/comments.ts — The app's stickied results comment, and players sharing their result under it.
// Devvit Rules (User Actions): score comments are posted by the user, only from an explicit button,
// as a reply to a single stickied comment.

import { context, redis, reddit } from '@devvit/web/server';
import type { T1, T3 } from '@devvit/web/shared';
import type { RaceResult } from '../../shared/types.ts';
import { crowdShares, pointsFor } from '../../shared/engine.ts';
import { ROSTER } from '../../shared/roster.ts';
import { parseTip } from '../../shared/tip.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';
import { displayNames } from './stable.ts';

const CLAIM_TIMEOUT_MS = 2 * 60 * 1000;
const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

/** Horse names as raced that day: the card's names (the moderator's setup), claimed Stable Shop names win. */
async function namesFor(day: number): Promise<(id: number) => string> {
  const claimed = await displayNames(day);
  const card = await redis.get(keys.card(day));
  const onCard = new Map<number, string>(card ? (JSON.parse(card) as { horses: { id: number; name: string }[] }).horses.map((h) => [h.id, h.name]) : []);
  return (id) => claimed.get(id) ?? onCard.get(id) ?? ROSTER.find((h) => h.id === id)?.name ?? `Horse ${id}`;
}

/**
 * Posts (once) the app's results comment on `day`'s race post and stickies it.
 * Safe to call any number of times, concurrently. Returns the comment id, or null if not possible yet.
 */
export async function ensureResultsComment(day: number, now: number): Promise<T1 | null> {
  const existing = await redis.get(keys.resultComment(day));
  if (existing) return existing as T1;

  const [resultJson, postId] = await Promise.all([redis.get(keys.result(day)), redis.get(keys.postId(day))]);
  if (!resultJson || !postId) return null; // race hasn't run, or the day has no post

  const claimed = await redis.hSetNX(keys.commentClaims, String(day), String(now));
  if (!claimed) {
    const since = Number(await redis.hGet(keys.commentClaims, String(day)));
    if (!(now - since > CLAIM_TIMEOUT_MS)) return null;
    await redis.hSet(keys.commentClaims, { [String(day)]: String(now) });
  }

  try {
    const raced = await redis.get(keys.resultComment(day));
    if (raced) return raced as T1;

    const result = JSON.parse(resultJson) as RaceResult;
    const comment = await reddit.submitComment({ id: postId as T3, text: await resultsText(day, result) });
    // Stored before stickying: a failed sticky must never cause a second results comment.
    await redis.set(keys.resultComment(day), comment.id);
    await redis.expire(keys.resultComment(day), DAY_DATA_TTL_SECONDS);
    try {
      await comment.distinguish(true);
    } catch (error) {
      console.error(`[results-comment] day ${day}: posted but could not sticky`, error);
    }
    return comment.id;
  } finally {
    await redis.hDel(keys.commentClaims, [String(day)]);
  }
}

async function resultsText(day: number, result: RaceResult): Promise<string> {
  const counts = await redis.hGetAll(keys.counts(day));
  const players = Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const winner = result.order[0];
  const horseName = await namesFor(day);
  const cardJson = await redis.get(keys.card(day));
  const stories = cardJson ? ((JSON.parse(cardJson) as { headlines?: string[] }).headlines ?? []) : [];
  const backed = players > 0 ? Math.round((100 * (Number(counts[String(winner)]) || 0)) / players) : 0;

  // Everything that gives the result away is in Reddit spoiler tags (>!…!<), so the replay isn't spoiled.
  const crowdLine =
    players === 0
      ? 'Nobody tipped this one.'
      : `>!${backed === 0 ? 'Nobody saw it coming: ' : ''}${backed}% of ${players} tipsters backed the winner.!<`;

  return [
    `🏆 **Race Day ${day} results** (watch the race in the post first, or tap to reveal)`,
    '',
    ...(stories.length ? [`The story going in: ${stories.join(' · ')}`, ''] : []),
    `Winner: >!${horseName(winner)}, ${result.margin}${result.replay?.photo ? ' (photo finish 📸)' : ''}!<`,
    '',
    crowdLine,
    '',
    `Full order: >!${result.order.map((id, i) => `${PLACE[i]} ${horseName(id)}`).join(' · ')}!<`,
    '',
    ...(result.why?.length ? ['**Why it happened**', '', ...result.why.map((line) => `- >!${line}!<`), ''] : []),
    '*Reply to this comment with your result using the Share button in the game. Free prediction game, points only.*',
  ].join('\n');
}

export type ShareOutcome =
  | { ok: true; commentId: T1 }
  | { ok: false; status: 400 | 404 | 409; error: string };

/** Posts the caller's result for `day` as a reply to the results comment, as the user. One share per race. */
export async function shareResult(day: number, userId: string, now: number): Promise<ShareOutcome> {
  const resultJson = await redis.get(keys.result(day));
  if (!resultJson) return { ok: false, status: 404, error: 'This race has not run yet.' };

  const tipJson = await redis.hGet(keys.tips(day), userId);
  const tip = tipJson ? safeTip(tipJson) : null;
  if (!tip) return { ok: false, status: 400, error: 'You did not tip this race.' };

  // Claim the share BEFORE posting: hSetNX lets exactly one request through, so a double tap or a
  // retry can never post two comments. Released again if posting fails.
  if (!(await redis.hSetNX(keys.shares(day), userId, 'pending'))) {
    return { ok: false, status: 409, error: 'You already shared your result for this race.' };
  }
  await redis.expire(keys.shares(day), DAY_DATA_TTL_SECONDS);
  try {
    return await postShare(day, userId, tip.horseId, resultJson, now);
  } catch (error) {
    await redis.hDel(keys.shares(day), [userId]);
    throw error;
  }
}

async function postShare(day: number, userId: string, horseId: number, resultJson: string, now: number): Promise<ShareOutcome> {
  const parent = await ensureResultsComment(day, now);
  if (!parent) {
    await redis.hDel(keys.shares(day), [userId]);
    return { ok: false, status: 409, error: 'The results comment is being posted. Try again in a moment.' };
  }

  const result = JSON.parse(resultJson) as RaceResult;
  const place = result.order.indexOf(horseId);
  const points = Number(await redis.hGet(keys.dayPoints(day), userId)) || pointsFor(place, await shareOf(day, horseId));

  // The text is built here from stored data, never taken from the client.
  const horseName = await namesFor(day);
  const text = `I tipped **${horseName(horseId)}** on Race Day ${day}: >!finished ${PLACE[place] ?? '?'}, +${points} points!< 🐎`;
  const comment = await reddit.submitComment({ id: parent, text, runAs: 'USER' });

  await redis.hSet(keys.shares(day), { [userId]: comment.id });
  console.log(`[share] day ${day}: ${context.username ?? userId} shared ${comment.id}`);
  return { ok: true, commentId: comment.id };
}

/** TEST TOOL support: removes the results comment so a reset race can post a fresh one. */
export async function deleteResultsComment(day: number): Promise<void> {
  const id = await redis.get(keys.resultComment(day));
  if (id) {
    try {
      await (await reddit.getCommentById(id as T1)).delete();
    } catch (error) {
      console.error(`[results-comment] day ${day}: could not delete ${id}`, error);
    }
  }
  await redis.del(keys.resultComment(day), keys.shares(day));
  await redis.hDel(keys.commentClaims, [String(day)]);
}

async function shareOf(day: number, horseId: number): Promise<number> {
  const counts = await redis.hGetAll(keys.counts(day));
  const ids = ROSTER.map((h) => h.id);
  return crowdShares(ids.map((id) => Number(counts[String(id)]) || 0))[ids.indexOf(horseId)] ?? 0;
}

function safeTip(json: string) {
  try {
    return parseTip(JSON.parse(json));
  } catch {
    return null;
  }
}
