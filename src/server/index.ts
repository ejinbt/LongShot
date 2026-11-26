import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { api } from './routes/api.js';
import { menu } from './routes/menu.js';
import { triggers } from './routes/triggers.js';
import { scheduler } from './routes/scheduler.ts';
import { countError } from './core/stats.ts';

const app = new Hono();
const internal = new Hono();

internal.route('/menu', menu);
internal.route('/triggers', triggers);
internal.route('/scheduler', scheduler);

app.route('/api', api);
app.route('/internal', internal);

// Any unexpected failure (e.g. a Redis write blocked by storage limits) returns a clean JSON error
// instead of crashing the request. Details go to the logs, not to players.
app.onError(async (err, c) => {
  console.error(`[${c.req.method} ${c.req.path}]`, err);
  await countError(Date.now());
  return c.json({ error: 'Something went wrong. Please try again.' }, 500);
});

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
