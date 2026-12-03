// src/server/core/post.ts — One race post per day, created safely even if the menu, the install
// trigger and (step 3) the daily job all ask at once.

import { context, redis, reddit } from '@devvit/web/server';
import type { T3 } from '@devvit/web/shared';
import type { Post } from '@devvit/web/server';
import type { RaceCard } from '../../shared/types.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';
import { ensureCard } from './card.ts';

/** A claim older than this is treated as abandoned (its request crashed) and can be taken over. */
const CLAIM_TIMEOUT_MS = 2 * 60 * 1000;

export type RacePost = { postId: T3; created: boolean };

/**
 * Returns the race post for `day`, creating it if it doesn't exist yet.
 * Returns null if another request is creating it right now (try again in a moment).
 */
export async function ensureRacePost(day: number, now: number): Promise<RacePost | null> {
  const existing = await redis.get(keys.postId(day));
  if (existing) return { postId: existing as T3, created: false };

  // Claim the right to create this day's post. hSetNX succeeds for exactly one request.
  const claimed = await redis.hSetNX(keys.postClaims, String(day), String(now));
  if (!claimed) {
    const since = Number(await redis.hGet(keys.postClaims, String(day)));
    if (!(now - since > CLAIM_TIMEOUT_MS)) return null; // someone else is creating it
    await redis.hSet(keys.postClaims, { [String(day)]: String(now) }); // stale claim: take over
  }

  try {
    // Re-check after claiming: a previous holder may have finished just before we claimed.
    const raced = await redis.get(keys.postId(day));
    if (raced) return { postId: raced as T3, created: false };

    const card = await ensureCard(day, now);
    const post = await reddit.submitCustomPost({
      title: postTitle(card),
      entry: 'default',
      postData: { day },
      textFallback: { text: fallbackText(card) },
    });

    await redis.set(keys.postId(day), post.id);
    await redis.expire(keys.postId(day), DAY_DATA_TTL_SECONDS);
    await redis.set(keys.postDay(post.id), String(day));
    await redis.expire(keys.postDay(post.id), DAY_DATA_TTL_SECONDS);
    const newest = day >= (await getLatestDay());
    await bumpLatestDay(day);
    await featurePost(post, day, newest);
    return { postId: post.id, created: true };
  } finally {
    await redis.hDel(keys.postClaims, [String(day)]);
  }
}

/**
 * Makes a new race post visible: approve it (posts from a new app account are often held by Reddit's
 * spam filter, so they open by link but never show in the feed) and pin the newest race to the top
 * of the subreddit, unpinning the previous one. Failures are logged and never undo the post.
 */
export async function featurePost(post: Post, day: number, newest: boolean): Promise<void> {
  try {
    await post.approve();
  } catch (error) {
    console.error(`[post] day ${day}: could not approve ${post.id}`, error);
  }
  if (!newest) return;
  try {
    // Unpin every older race post of ours: the one we remember, plus any still pinned (e.g. after a restart
    // forgot it), so old races never fill the subreddit's pin slots. A moderator's own pins are left alone.
    for (const old of await ourPinnedRaces(post.id)) {
      await old.unsticky().catch((error) => console.log(`[post] could not unpin old race ${old.id}: ${String(error)}`));
    }
    if (!post.isStickied()) await post.sticky();
    await redis.set(keys.pinnedPost, post.id);
  } catch (error) {
    // 409 from Reddit: already pinned, or both pin slots hold a moderator's own posts.
    if (String(error).includes('409')) {
      const fresh = await reddit.getPostById(post.id).catch(() => null);
      if (fresh?.isStickied()) {
        await redis.set(keys.pinnedPost, post.id);
        return; // already pinned: fine
      }
      console.log(`[post] day ${day}: could not pin ${post.id}: both pin slots are taken by other posts. Unpin one to show the race on top.`);
    } else console.error(`[post] day ${day}: could not pin ${post.id}`, error);
  }
}

/** Our race posts that are pinned right now, except `keep`. */
async function ourPinnedRaces(keep: string): Promise<Post[]> {
  const found = new Map<string, Post>();
  const remembered = await redis.get(keys.pinnedPost);
  if (remembered && remembered !== keep) {
    const p = await reddit.getPostById(remembered as T3).catch(() => null); // may be gone
    if (p?.isStickied()) found.set(p.id, p);
  }
  const subredditName = context.subredditName;
  if (subredditName) {
    // Pinned posts are at the top of Hot.
    const hot = await reddit.getHotPosts({ subredditName, limit: 4, pageSize: 4 }).all().catch(() => [] as Post[]);
    for (const p of hot) {
      if (p.id !== keep && p.isStickied() && (await dayOfPost(p.id))) found.set(p.id, p);
    }
  }
  return [...found.values()];
}

/** Highest race day that has a post (0 if none yet). */
export async function getLatestDay(): Promise<number> {
  return Number(await redis.get(keys.latestDay)) || 0;
}

/** Race day of a post we created, or null if it isn't one of ours. */
export async function dayOfPost(postId: string): Promise<number | null> {
  const day = Number(await redis.get(keys.postDay(postId)));
  return Number.isInteger(day) && day >= 1 ? day : null;
}

async function bumpLatestDay(day: number): Promise<void> {
  // Only the creator of a day's post reaches here (claim held), so a plain compare-then-set is fine.
  if (day > (await getLatestDay())) await redis.set(keys.latestDay, String(day));
}

const TRACK = { dry: 'Dry', muddy: 'Muddy', snow: 'Snow', night: 'Night' } as const;
const DIST = { sprint: 'Sprint', mile: 'Mile', marathon: 'Marathon' } as const;

export function postTitle(card: Pick<RaceCard, 'day' | 'conditions'>): string {
  const { track, dist, crowd } = card.conditions;
  return `Daily Derby · Race Day ${card.day}: ${TRACK[track]} ${DIST[dist]}, ${crowd === 'loud' ? 'Loud' : 'Quiet'} Crowd`;
}

/** Shown on old.reddit.com and other clients that can't run the game. */
export function fallbackText(card: RaceCard | Pick<RaceCard, 'day' | 'conditions' | 'horses' | 'headlines'>): string {
  const runners = card.horses.map((h) => `${h.id}. ${h.name}`).join(' · ');
  return [
    `**${postTitle(card)}**`,
    '',
    ...(card.headlines?.length ? [`Today's story: ${card.headlines.join(' · ')}`, ''] : []),
    `Runners: ${runners}`,
    '',
    'Daily Derby is an interactive game: open this post in the Reddit app or on new Reddit to tip a horse.',
    'Free prediction game. Points only, no stakes.',
  ].join('\n');
}
