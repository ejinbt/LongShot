// src/server/core/flair.ts — Opt-in "Top Tipster" user flair (off by default; Devvit Rules: consent before
// changing anything on a user's account). Turning it off removes the flair.

import { context, redis, reddit } from '@devvit/web/server';
import { keys } from './keys.ts';

export async function getFlairOptIn(userId: string): Promise<boolean> {
  return Boolean(await redis.hGet(keys.flairOptIn, userId));
}

export async function setFlairOptIn(userId: string, username: string, enabled: boolean): Promise<void> {
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('No subreddit in context');

  if (enabled) {
    await reddit.setUserFlair({ subredditName, username, text: await flairText(userId) });
    await redis.hSet(keys.flairOptIn, { [userId]: username });
    await redis.hSet(keys.userNames, { [userId]: username }); // so the deleted-account sweep covers them
  } else {
    // Record "off" first: even if Reddit's call fails, we never set this flair again.
    await redis.hDel(keys.flairOptIn, [userId]);
    await reddit.removeUserFlair(subredditName, username);
  }
}

/** After a race: refresh the flair of opted-in players who took part. Failures never affect the race. */
export async function refreshFlairs(userIds: string[]): Promise<void> {
  const subredditName = context.subredditName;
  if (!subredditName || userIds.length === 0) return;
  for (const userId of userIds) {
    const username = await redis.hGet(keys.flairOptIn, userId);
    if (!username) continue;
    try {
      await reddit.setUserFlair({ subredditName, username, text: await flairText(userId) });
    } catch (error) {
      console.error(`[flair] could not refresh u/${username}`, error);
    }
  }
}

async function flairText(userId: string): Promise<string> {
  const points = Number(await redis.hGet(keys.userStats(userId), 'points')) || 0;
  return `Top Tipster · ${points} pts`;
}
