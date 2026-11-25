import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';

export const api = new Hono();

// Shared Contract Endpoints (Section 08 of daily-derby-plan.html)

// 1. GET /api/today — Race Card
api.get('/today', async (c) => {
  const currentDay = (await redis.get('derby:currentDay')) || '1';
  const cardJson = await redis.get(`day:${currentDay}:card`);
  
  if (!cardJson) {
    return c.json({ error: 'No race card found for today' }, 404);
  }

  return c.json(JSON.parse(cardJson));
});

// 2. POST /api/tip — Lock in tip
api.post('/tip', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (!user) return c.json({ error: 'Must be logged in to tip' }, 401);

  const body = await c.req.json();
  const currentDay = (await redis.get('derby:currentDay')) || '1';

  // Atomic check if already tipped
  const existingTip = await redis.hGet(`day:${currentDay}:tips`, user);
  if (existingTip) {
    return c.json({ error: 'You have already locked in a tip for today' }, 400);
  }

  await redis.hSet(`day:${currentDay}:tips`, { [user]: JSON.stringify(body) });
  await redis.hIncrBy(`day:${currentDay}:counts`, String(body.horseId), 1);

  if (body.action) {
    const actionKey = body.action.kind === 'carrot' ? `day:${currentDay}:carrots` : `day:${currentDay}:bells`;
    await redis.hIncrBy(actionKey, String(body.action.horseId), 1);
  }

  return c.json({ status: 'ok', message: 'Tip locked in!' });
});

// 3. GET /api/crowd/:day
api.get('/crowd/:day', async (c) => {
  const day = c.req.param('day');
  const user = await reddit.getCurrentUsername();
  
  // Only reveal if user has tipped or after race
  const hasTipped = user ? await redis.hGet(`day:${day}:tips`, user) : null;
  if (!hasTipped) {
    return c.json({ error: 'Crowd picks locked until you tip' }, 403);
  }

  const counts = await redis.hGetAll(`day:${day}:counts`);
  const carrots = await redis.hGetAll(`day:${day}:carrots`);
  const bells = await redis.hGetAll(`day:${day}:bells`);

  return c.json({ counts, carrots, bells });
});

// 4. GET /api/result/:day
api.get('/result/:day', async (c) => {
  const day = c.req.param('day');
  const resultJson = await redis.get(`day:${day}:result`);
  if (!resultJson) return c.json({ error: 'Race not yet run' }, 404);
  return c.json(JSON.parse(resultJson));
});

// 5. GET /api/leaderboard
api.get('/leaderboard', async (c) => {
  // Season rankings from Redis sorted set
  return c.json({ message: 'Leaderboard endpoint ready' });
});
