// src/server/core/restart.ts — TEST TOOL: wipe the whole derby in this subreddit and start again from Day 1.
// Deletes every race post the app made and every key in keys.ts. Remove before submission.

import { redis, reddit } from '@devvit/web/server';
import type { T3 } from '@devvit/web/shared';
import { ROSTER } from '../../shared/roster.ts';
import { GUESTS } from '../../shared/guests.ts';
import { keys } from './keys.ts';
import { forgetApplied } from './horseSetup.ts';
import { getLatestDay } from './post.ts';

/** Days beyond the latest post to clean too (forecast/next-day leftovers). */
const EXTRA_DAYS = 3;

export async function restartDerby(): Promise<{ posts: number; days: number }> {
  const latest = await getLatestDay();
  const lastDay = Math.max(latest, 1) + EXTRA_DAYS;

  // 1. Collect the posts, and forget which day each belongs to FIRST, so the onPostDelete
  //    trigger (which fires after we delete them) finds nothing to mark as "removed".
  const postIds: string[] = [];
  for (let day = 1; day <= lastDay; day++) {
    const id = await redis.get(keys.postId(day));
    if (id) {
      postIds.push(id);
      await redis.del(keys.postDay(id));
    }
  }

  // 2. Players: everyone who ever scored or named themselves.
  const players = new Set<string>();
  for (const { member } of await redis.zRange(keys.season, 0, -1, { by: 'rank' })) players.add(member);
  for (const id of Object.keys(await redis.hGetAll(keys.userNames))) players.add(id);
  for (const id of players) await redis.del(keys.userStats(id));

  // 3. Every per-day key.
  for (let day = 1; day <= lastDay; day++) {
    await redis.del(
      keys.card(day), keys.tips(day), keys.counts(day), keys.carrots(day), keys.bells(day), keys.result(day),
      keys.postId(day), keys.dayPoints(day), keys.resultComment(day), keys.shares(day), keys.takes(day), keys.takesComment(day), keys.watched(day),
      keys.stats(day), keys.visitors(day), keys.postRemoved(day), keys.stable(day), keys.stylers(day),
      keys.namers(day), keys.hayLog(day)
    );
  }

  // 4. Every global key (launch date last: the next request starts Day 1 today).
  await redis.del(...ROSTER.map((h) => keys.form(h.id)), ...GUESTS.map((g) => keys.guestForm(g.guest)));
  await forgetApplied(); // the moderator's horse setup itself is kept
  await redis.del(
    keys.latestDay, keys.raceClaims, keys.postClaims, keys.commentClaims, keys.season, keys.sharpest, keys.userNames,
    keys.pinnedPost, keys.sweepCursor, keys.tuning, keys.flairOptIn, keys.hay, keys.starterChest, keys.streak, keys.nameDay, keys.recentLines,
    keys.launchDate
  );

  // 5. Finally the posts themselves (removes their comments too).
  let deleted = 0;
  for (const id of postIds) {
    try {
      await (await reddit.getPostById(id as T3)).delete();
      deleted++;
    } catch (error) {
      console.error(`[restart] could not delete post ${id}`, error);
    }
  }
  return { posts: deleted, days: lastDay };
}
