import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { resolveDay } from '../core/card.ts';
import { ensureRacePost } from '../core/post.ts';

export const triggers = new Hono();

// On install: start the derby (launch date = today, race day 1) and post today's race.
triggers.post('/on-app-install', async (c) => {
  try {
    const now = Date.now();
    const day = await resolveDay(now);
    const post = await ensureRacePost(day, now);
    return c.json<TriggerResponse>({
      status: 'success',
      message: post ? `Race Day ${day} post ready (${post.postId})` : 'Race post is being created by another request',
    });
  } catch (error) {
    console.error('Error in on-app-install:', error);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create the race post' }, 400);
  }
});
