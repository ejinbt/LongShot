import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { resolveDay } from '../core/card.ts';
import { ensureRacePost } from '../core/post.ts';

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
