// src/server/core/privacy.ts — Devvit Rules "Enable and respect user deletions".
// - Post deleted: remove everything stored about that race post (tips, results, counts). The daily job
//   won't re-create a post a moderator removed; the "Create Daily Derby Post" menu item still can.
// - Comment deleted: forget it (a deleted share can be shared again; a deleted results comment isn't re-posted).
// - Account deleted: Reddit sends no event, so a sweep checks known players a few at a time and removes
//   every trace of an account that no longer exists. Per-day data also expires after 30 days.

import { redis, reddit } from '@devvit/web/server';
import type { T2 } from '@devvit/web/shared';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';
import { dayOfPost, getLatestDay } from './post.ts';
import { forgetStableUser } from './stable.ts';

/** Players checked per daily tick (every 5 minutes): ~14,000 a day. */
const SWEEP_BATCH = 50;

export async function onRacePostDeleted(postId: string): Promise<number | null> {
  const day = await dayOfPost(postId);
  if (!day) return null; // not one of our race posts
  await redis.del(
    keys.card(day),
    keys.tips(day),
    keys.counts(day),
    keys.carrots(day),
    keys.bells(day),
    keys.result(day),
    keys.dayPoints(day),
    keys.watched(day),
    keys.shares(day),
    keys.takes(day),
    keys.visitors(day),
    keys.stats(day),
    keys.stable(day),
    keys.stylers(day),
    keys.namers(day),
    keys.hayLog(day),
    keys.postId(day)
  );
  // A moderator removed it: the daily job won't post it again by itself ("Create Daily Derby Post" can).
  // keys.postDay (an id, allowed metadata) is kept; keys.resultComment (an id) stops a results re-post.
  await redis.set(keys.postRemoved(day), '1');
  await redis.expire(keys.postRemoved(day), DAY_DATA_TTL_SECONDS);
  return day;
}

export async function onCommentDeleted(commentId: string, postId: string): Promise<void> {
  const day = await dayOfPost(postId);
  if (!day) return;
  const shares = await redis.hGetAll(keys.shares(day));
  const sharers = Object.entries(shares).filter(([, id]) => id === commentId).map(([userId]) => userId);
  if (sharers.length) await redis.hDel(keys.shares(day), sharers);
  // A deleted take is forgotten: never credited in "Called it".
  const takes = await redis.hGetAll(keys.takes(day));
  const takers = Object.entries(takes).filter(([, id]) => id === commentId).map(([userId]) => userId);
  if (takers.length) await redis.hDel(keys.takes(day), takers);
  // The results comment id is kept on purpose (see above): a moderator's removal is respected.
}

/** Removes every stored trace of a user: totals, leaderboard, name, flair choice, and per-day records. */
export async function forgetUser(userId: string): Promise<void> {
  await redis.del(keys.userStats(userId));
  await redis.zRem(keys.season, [userId]);
  await redis.zRem(keys.sharpest, [userId]);
  await redis.hDel(keys.userNames, [userId]);
  await redis.hDel(keys.flairOptIn, [userId]);
  const latest = await getLatestDay();
  const days: number[] = [];
  for (let day = Math.max(1, latest - 31); day <= latest; day++) {
    days.push(day);
    for (const key of [keys.tips(day), keys.dayPoints(day), keys.watched(day), keys.shares(day), keys.takes(day), keys.visitors(day), keys.journeys(day)]) {
      await redis.hDel(key, [userId]);
    }
  }
  await forgetStableUser(userId, days); // Hay, streak, and "styled by" / horse-name credits
}

/**
 * Checks the next few known players; forgets any whose account no longer exists.
 * Resumes where it stopped (a cursor in Redis), so the whole player list is covered over time.
 */
export async function sweepDeletedAccounts(): Promise<string[]> {
  const cursor = Number(await redis.get(keys.sweepCursor)) || 0;
  const page = await redis.hScan(keys.userNames, cursor, undefined, SWEEP_BATCH);
  const forgotten: string[] = [];
  for (const { field: userId } of page.fieldValues) {
    if (userId.startsWith('testbot:')) continue;
    let exists = true;
    try {
      exists = Boolean(await reddit.getUserById(userId as T2));
    } catch {
      exists = true; // a failed lookup is not proof of deletion: try again next sweep
    }
    if (!exists) {
      await forgetUser(userId);
      forgotten.push(userId);
    }
  }
  await redis.set(keys.sweepCursor, String(page.cursor)); // 0 = start over next time
  return forgotten;
}
