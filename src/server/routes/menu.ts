import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit } from '@devvit/web/server';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await reddit.submitCustomPost({
      title: '🏇 Daily Derby: Today\'s Race is Live! Tip your horse',
    });

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating Daily Derby post: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: { text: 'Failed to create post', appearance: 'neutral' },
      },
      400
    );
  }
});
