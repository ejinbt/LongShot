import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { reddit } from '@devvit/web/server';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    await reddit.submitCustomPost({
      title: '🏇 Welcome to Daily Derby! Today\'s Race is Ready',
    });

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: 'Daily Derby post created upon installation',
      },
      200
    );
  } catch (error) {
    console.error(`Error in on-app-install: ${error}`);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to auto-create post',
      },
      400
    );
  }
});
