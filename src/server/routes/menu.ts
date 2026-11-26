import { Hono } from 'hono';
import type { MenuItemRequest, UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { resolveDay } from '../core/card.ts';
import { keys } from '../core/keys.ts';
import { dayOfPost, ensureRacePost, getLatestDay } from '../core/post.ts';
import { resetRace, runRace } from '../core/race.ts';
import { addTestBots, BOT_POOL } from '../core/bots.ts';
import { ensureResultsComment } from '../core/comments.ts';

export const menu = new Hono();

// Moderator menu: "Create Daily Derby Post". Safe to press any number of times:
// it only ever creates one post per race day and otherwise opens the existing one.
menu.post('/post-create', async (c) => {
  try {
    const now = Date.now();
    const day = await resolveDay(now);
    const post = await ensureRacePost(day, now);
    if (!post) {
      return c.json<UiResponse>({ showToast: { text: "Today's race post is being created. Try again in a moment." } });
    }
    return c.json<UiResponse>({
      ...(post.created ? {} : { showToast: { text: `Race Day ${day} already has a post. Opening it.` } }),
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.postId}`,
    });
  } catch (error) {
    console.error('Error creating Daily Derby post:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to create the race post.', appearance: 'neutral' } }, 400);
  }
});

// ---- Moderator test tools: let us test a whole race day without waiting for 00:00 UTC ----

// On a race post: "Run this race now (test)". Closes tips early and runs the real race.
menu.post('/run-race', async (c) => {
  try {
    const { targetId } = await c.req.json<MenuItemRequest>();
    const day = await findDayOfPost(targetId);
    if (!day) return c.json<UiResponse>({ showToast: { text: 'This is not a Daily Derby race post.' } });

    const run = await runRace(day, Date.now());
    if (!run) return c.json<UiResponse>({ showToast: { text: 'This race is already running. Try again in a moment.' } });
    const winner = run.result.events.at(-1)?.text ?? 'Race finished.';
    const comment = await ensureResultsComment(day, Date.now()).catch((error) => {
      console.error(`[run-race] day ${day}: results comment failed`, error);
      return null;
    });
    console.log(`[run-race] day ${day} post ${targetId}: ${run.ran ? 'ran' : 'already ran'}, order ${run.result.order.join(',')}, results comment ${comment ?? 'none'}`);
    return c.json<UiResponse>({
      showToast: { text: run.ran ? `Race Day ${day} run: ${winner} Reload the post to watch.` : `Race Day ${day} already ran.`, appearance: 'success' },
    });
  } catch (error) {
    console.error('Error running race:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to run the race.', appearance: 'neutral' } }, 400);
  }
});

// On a race post: "Reset this race (test)". Back to open with no tips; undoes points and form.
menu.post('/reset-race', async (c) => {
  try {
    const { targetId } = await c.req.json<MenuItemRequest>();
    const day = await findDayOfPost(targetId);
    if (!day) return c.json<UiResponse>({ showToast: { text: 'This is not a Daily Derby race post.' } });
    const reset = await resetRace(day);
    console.log(`[reset-race] day ${day} post ${targetId}: cleared ${reset.tips} tips, result ${reset.hadResult ? 'removed' : 'none'}`);
    return c.json<UiResponse>({
      showToast: { text: `Race Day ${day} reset: ${reset.tips} tips cleared. Reload the post.`, appearance: 'success' },
    });
  } catch (error) {
    console.error('Error resetting race:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to reset the race.', appearance: 'neutral' } }, 400);
  }
});

// On a race post: "Add 20 test bots (test)". Fake tipsters so we can see a busy crowd.
menu.post('/add-bots', async (c) => {
  try {
    const { targetId } = await c.req.json<MenuItemRequest>();
    const day = await findDayOfPost(targetId);
    if (!day) return c.json<UiResponse>({ showToast: { text: 'This is not a Daily Derby race post.' } });
    const bots = await addTestBots(day, Date.now());
    if (bots === 'closed') return c.json<UiResponse>({ showToast: { text: 'Tips are closed for this race. Reset it first.' } });
    console.log(`[add-bots] day ${day} post ${targetId}: +${bots.added} bots, ${bots.total} tips`);
    const text = bots.added > 0
      ? `Added ${bots.added} test bots: ${bots.total} players now. Reload the post.`
      : `All ${BOT_POOL} test bots have already tipped this race.`;
    return c.json<UiResponse>({ showToast: { text, appearance: 'success' } });
  } catch (error) {
    console.error('Error adding test bots:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to add test bots.', appearance: 'neutral' } }, 400);
  }
});

// In the subreddit menu: "Start next race day (test)". Creates the next day's post immediately.
menu.post('/next-day', async (c) => {
  try {
    const now = Date.now();
    const day = Math.max(await getLatestDay(), await resolveDay(now)) + 1;
    const post = await ensureRacePost(day, now);
    if (!post) return c.json<UiResponse>({ showToast: { text: 'That post is being created. Try again in a moment.' } });
    console.log(`[next-day] day ${day}: post ${post.postId} (${post.created ? 'created' : 'existing'})`);
    return c.json<UiResponse>({
      showToast: { text: `Race Day ${day} is open.`, appearance: 'success' },
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.postId}`,
    });
  } catch (error) {
    console.error('Error starting next race day:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to start the next race day.', appearance: 'neutral' } }, 400);
  }
});

/** Day of one of our race posts. Posts created before the reverse lookup existed are found by scanning. */
async function findDayOfPost(postId: string): Promise<number | null> {
  const direct = await dayOfPost(postId);
  if (direct) return direct;
  const upTo = Math.max(await getLatestDay(), await resolveDay(Date.now())) + 1;
  for (let d = 1; d <= upTo; d++) {
    if ((await redis.get(keys.postId(d))) === postId) return d;
  }
  return null;
}
