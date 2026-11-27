import { Hono } from 'hono';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import { redis } from '@devvit/web/server';
import { dailyTick } from '../core/daily.ts';
import { keys } from '../core/keys.ts';

export const scheduler = new Hono();

// Cron "daily-tick" (devvit.json): every 5 minutes. Runs closed races, posts results, opens today's post.
// Quiet when there is nothing to do; logs only when it changed something or hit an error.
scheduler.post('/daily-tick', async (c) => {
  await c.req.json<TaskRequest>().catch(() => null);
  const now = Date.now();
  // Heartbeat: proves the cron fires even when there is nothing to do. One log line per hour.
  const previous = Number(await redis.get(keys.lastTick).catch(() => null)) || 0;
  await redis.set(keys.lastTick, String(now)).catch(() => {});
  if (Math.floor(previous / 3_600_000) !== Math.floor(now / 3_600_000)) {
    console.log(`[daily] heartbeat ${new Date(now).toISOString()} (previous run ${previous ? new Date(previous).toISOString() : 'never'})`);
  }
  const report = await dailyTick(now);
  if (report.ran.length || report.commented.length || report.post !== 'unchanged' || report.forgotten || report.errors.length) {
    console.log(`[daily] ${JSON.stringify({ ...report, seen: undefined })}`);
  }
  return c.json<TaskResponse>({}, 200);
});
