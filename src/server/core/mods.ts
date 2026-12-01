// src/server/core/mods.ts — Is the current user a moderator of this subreddit? Used to show the Mod Studio
// button (/api/today) and to guard its save endpoint. Cached for 10 minutes so post opens stay fast.

import { context, reddit, redis } from '@devvit/web/server';

const TTL_SECONDS = 10 * 60;

export async function isModerator(): Promise<boolean> {
  const { userId, username, subredditName } = context;
  if (!userId || !username || !subredditName) return false;
  const key = `derby:isMod:${userId}`;
  const cached = await redis.get(key);
  if (cached === '1' || cached === '0') {
    console.log(`[mods] u/${username}: ${cached === '1' ? 'mod' : 'not a mod'} (cached)`);
    return cached === '1';
  }
  let mod = false;
  try {
    const found = await reddit.getModerators({ subredditName, username }).all();
    mod = found.some((u) => u.username.toLowerCase() === username.toLowerCase());
  } catch (error) {
    console.error('[mods] moderator check failed:', error);
    return false; // not cached: try again next time
  }
  console.log(`[mods] u/${username} in r/${subredditName}: ${mod ? 'mod' : 'not a mod'}`);
  await redis.set(key, mod ? '1' : '0');
  await redis.expire(key, TTL_SECONDS);
  return mod;
}
