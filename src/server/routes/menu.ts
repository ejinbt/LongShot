import { Hono } from 'hono';
import type { MenuItemRequest, UiResponse } from '@devvit/web/shared';
import { context, redis, reddit } from '@devvit/web/server';
import { resolveDay } from '../core/card.ts';
import { keys } from '../core/keys.ts';
import { dayOfPost, ensureRacePost, featurePost, getLatestDay } from '../core/post.ts';
import { getDayStats, getErrors } from '../core/stats.ts';
import { getLaunchDate } from '../core/card.ts';
import { dateForDay, startOfUtcDate, utcDate } from '../../shared/day.ts';
import { restartDerby } from '../core/restart.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export const menu = new Hono();

// Moderator menu: "Create Daily Derby Post". Safe to press any number of times:
// it only ever creates one post per race day and otherwise opens the existing one.
menu.post('/post-create', async (c) => {
  try {
    const now = Date.now();
    const day = await resolveDay(now);
    await redis.del(keys.postRemoved(day)); // a mod asking for the post overrides an earlier deletion
    const post = await ensureRacePost(day, now);
    if (!post) {
      return c.json<UiResponse>({ showToast: { text: "Today's race post is being created. Try again in a moment." } });
    }
    // Existing post: approve and pin it again (fixes a post held by Reddit's spam filter or unpinned).
    if (!post.created) await featurePost(await reddit.getPostById(post.postId), day, day >= (await getLatestDay()));
    return c.json<UiResponse>({
      ...(post.created ? {} : { showToast: { text: `Race Day ${day} already has a post. Opening it.` } }),
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.postId}`,
    });
  } catch (error) {
    console.error('Error creating Daily Derby post:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to create the race post.', appearance: 'neutral' } }, 400);
  }
});

// In the subreddit menu: "Daily Derby usage stats". Anonymous counts for the last 7 race days (kept after launch).
menu.post('/stats', async (c) => {
  const now = Date.now();
  const latest = Math.max(await getLatestDay(), await resolveDay(now));
  const launch = await getLaunchDate(now);
  const lines: string[] = [];
  for (let day = latest; day >= Math.max(1, latest - 6); day--) {
    const s = await getDayStats(day);
    const errors = await getErrors(dateForDay(launch, day));
    const pct = (n: number, of: number) => (of > 0 ? `${Math.round((100 * n) / of)}%` : '–');
    const seen = s.replayWatched + s.replaySkipped + s.resultsSeen;
    const players = Math.max(s.visitors, s.tips); // tips can't outnumber players
    lines.push(
      `Day ${day}: ${s.visitors} players, ${s.opens} opens · ${s.tips} tips (${pct(s.tips, players)} of players)` +
        ` · 🥕 ${s.carrots} 🔔 ${s.bells} none ${s.noAction}` +
        ` · results seen by ${seen} (${s.replayWatched} watched replay, ${s.replaySkipped} skipped, ${s.resultsSeen} not told)` +
        ` · ${s.takes} takes · ${s.shares} shares · ${s.joins} joined · flair +${s.flairOn}/-${s.flairOff}` +
        ` · shop ${s.styled} styled, ${s.named} named, ${s.haySpent} Hay spent · ${errors} errors`
    );
  }
  const lastTick = Number(await redis.get(keys.lastTick)) || 0;
  const job = lastTick
    ? `Daily job last ran ${Math.round((now - lastTick) / 60_000)} min ago (${new Date(lastTick).toISOString().slice(0, 16)} UTC).`
    : 'Daily job has not run yet.';
  lines.unshift(job);
  console.log(`[stats] ${lines.join(' | ')}`);
  return c.json<UiResponse>({
    showForm: {
      name: 'statsForm',
      form: {
        title: 'Daily Derby usage stats',
        description: 'Anonymous counts per race day (newest first). Also written to the app logs.',
        acceptLabel: 'Close',
        fields: [{ type: 'paragraph', name: 'stats', label: 'Last 7 race days', defaultValue: lines.join('\n\n'), lineHeight: 12 }],
      },
    },
  });
});

menu.post('/stats-close', (c) => c.json<UiResponse>({}));

// In the subreddit menu: "Restart derby from Day 1 (test)". Asks first; the form submit does the wipe.
menu.post('/restart', (c) =>
  c.json<UiResponse>({
    showForm: {
      name: 'restartForm',
      form: {
        title: 'Restart Daily Derby from Day 1?',
        description:
          'Deletes EVERY Daily Derby race post (and their comments) and all game data: tips, results, points, ' +
          'leaderboard, horse form, Hay, cosmetics, tuning. This cannot be undone. A fresh Race Day 1 opens today.',
        acceptLabel: 'Delete everything and restart',
        fields: [{ type: 'string', name: 'confirm', label: 'Type RESTART to confirm', required: true }],
      },
    },
  })
);

menu.post('/restart-submit', async (c) => {
  try {
    const { confirm } = await c.req.json<{ confirm?: string }>();
    if (String(confirm ?? '').trim().toUpperCase() !== 'RESTART') {
      return c.json<UiResponse>({ showToast: { text: 'Not restarted: type RESTART to confirm.' } });
    }
    const wiped = await restartDerby();
    const now = Date.now();
    const post = await ensureRacePost(await resolveDay(now), now);
    console.log(`[restart] deleted ${wiped.posts} posts, cleared days 1-${wiped.days}, new post ${post?.postId ?? 'pending'}`);
    return c.json<UiResponse>({
      showToast: { text: `Restarted: ${wiped.posts} posts deleted. Race Day 1 is open.`, appearance: 'success' },
      ...(post ? { navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.postId}` } : {}),
    });
  } catch (error) {
    console.error('Error restarting derby:', error);
    return c.json<UiResponse>({ showToast: { text: 'Restart failed. Check the logs.', appearance: 'neutral' } }, 400);
  }
});
