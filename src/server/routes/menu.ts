import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis, reddit } from '@devvit/web/server';
import { ensureCard, resolveDay, restoreOriginalHorses } from '../core/card.ts';
import { keys } from '../core/keys.ts';
import { ensureRacePost, fallbackText, featurePost, getLatestDay } from '../core/post.ts';
import { getDayStats, getErrors } from '../core/stats.ts';
import { getLaunchDate } from '../core/card.ts';
import { dateForDay } from '../../shared/day.ts';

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

// In the subreddit menu: "Reset horses to original". Undoes every Mod Studio change (names and looks), from
// today's race if it hasn't run yet. Today's card keeps its lanes and guests, so tips already made still count.
menu.post('/reset-horses', async (c) => {
  try {
    const now = Date.now();
    const day = await resolveDay(now);
    const swaps = await restoreOriginalHorses(day);
    if (swaps === null) return c.json<UiResponse>({ showToast: { text: `Horses reset. Today's race has run, so they're back from Day ${day + 1}.` } });
    const postId = await redis.get(keys.postId(day));
    if (postId) {
      try {
        const post = await reddit.getPostById(postId as `t3_${string}`);
        await post.setTextFallback({ text: fallbackText(await ensureCard(day, now)) });
      } catch (error) {
        console.error('[horses] could not update the post text fallback:', error);
      }
    }
    return c.json<UiResponse>({ showToast: { text: `Horses reset to the originals for Day ${day}${swaps.length ? ` (${swaps.length} renamed back)` : ''}.`, appearance: 'success' } });
  } catch (error) {
    console.error('Error resetting horses:', error);
    return c.json<UiResponse>({ showToast: { text: 'Could not reset the horses.', appearance: 'neutral' } }, 400);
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
