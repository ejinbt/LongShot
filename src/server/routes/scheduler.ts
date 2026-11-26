import { Hono } from 'hono';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import { dailyTick } from '../core/daily.ts';

export const scheduler = new Hono();

// Cron "daily-tick" (devvit.json): every 5 minutes. Runs closed races, posts results, opens today's post.
// Quiet when there is nothing to do; logs only when it changed something or hit an error.
scheduler.post('/daily-tick', async (c) => {
  await c.req.json<TaskRequest>().catch(() => null);
  const report = await dailyTick(Date.now());
  if (report.ran.length || report.commented.length || report.post !== 'unchanged' || report.forgotten || report.errors.length) {
    console.log(`[daily] ${JSON.stringify(report)}`);
  }
  return c.json<TaskResponse>({}, 200);
});
