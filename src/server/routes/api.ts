import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type { CrowdView, Leaderboard, RaceResult, Tip } from '../../shared/types.ts';
import { crowdShares } from '../../shared/engine.ts';
import { parseTip } from '../../shared/tip.ts';
import { cardStatus, ensureCard, publicCard, resolveDay, seedForDay, type StoredCard } from '../core/card.ts';
import { forecastFor } from '../../shared/forecast.ts';
import { DAY_DATA_TTL_SECONDS, keys } from '../core/keys.ts';
import { getLeaderboard } from '../core/leaderboard.ts';
import { postTake, shareResult } from '../core/comments.ts';
import { cleanNote } from '../../shared/take.ts';
import { getFlairOptIn, setFlairOptIn } from '../core/flair.ts';
import { count, countVisitor } from '../core/stats.ts';
import { claimStable, claimStarterChest, displayNames, getStable, isSlot, onTipped } from '../core/stable.ts';
import { explainTip } from '../../shared/why.ts';
import { ROSTER } from '../../shared/roster.ts';
import { isModerator } from '../core/mods.ts';
import { journeyFinished, journeyTipped } from '../core/journeys.ts';
import { COATS, SILKS, cleanName, isEyeStyle, isHex, minimalSetup, pendingHorses, setUpField, type HorseSetup } from '../../shared/builds.ts';
import { getSetups, saveSetup } from '../core/horseSetup.ts';

export const api = new Hono();

// Shared contract: section 08 of daily-derby-plan.html, types in src/shared/types.ts.

// GET /api/today — the race card for this post's day, plus the caller's tip if any.
api.get('/today', async (c) => {
  const now = Date.now();
  const day = await resolveDay(now);
  const userId = context.userId;
  // Everything after the day is independent: run it in parallel (this is the first call every post open makes).
  const [card, resultCount, tipJson, watchedAt, nextSeed, , , isMod, joinedAt, takeId, racesRun] = await Promise.all([
    ensureCard(day, now),
    redis.exists(keys.result(day)),
    userId ? redis.hGet(keys.tips(day), userId) : undefined,
    userId ? redis.hGet(keys.watched(day), userId) : undefined,
    seedForDay(day + 1, now),
    count(day, 'opens'),
    userId ? countVisitor(day, userId) : undefined,
    userId ? isModerator() : false,
    userId ? redis.hGet(keys.joined, userId) : undefined,
    userId ? redis.hGet(keys.takes(day), userId) : undefined,
    userId ? redis.hGet(keys.userStats(userId), 'races') : undefined,
  ]);
  const hasResult = resultCount > 0;
  const myTip = parseStoredTip(tipJson);
  // Has played before (a finished race, or a tip today): the UI skips the first-visit guide. Server-side, so it
  // holds across devices and the Reddit app, where the browser's own storage doesn't last.
  const returning = Number(racesRun) > 0 || Boolean(myTip);
  // Spoiler guard: for a finished race, tell the UI whether this player has seen the replay yet.
  const watched = hasResult ? Boolean(watchedAt) : undefined;
  const forecast = forecastFor(day + 1, nextSeed.seed);
  // Mods: the saved horse changes that start next race day, so the Mod Studio can show them as waiting.
  const pending = isMod ? pendingHorses(card.horses, await getSetups()) : [];
  return c.json({
    ...publicCard(card, cardStatus(card, hasResult, now)),
    ...(myTip ? { myTip } : {}),
    ...(watched !== undefined ? { watched } : {}),
    forecast,
    ...(isMod ? { isMod: true, pendingHorses: pending } : {}),
    ...(joinedAt ? { joined: true } : {}),
    ...(takeId && takeId !== 'pending' ? { myTake: true } : {}),
    ...(returning ? { returning: true } : {}),
  });
});

// POST /api/take — body { note? }. Posts the caller's pre-race take AS THE USER, replying to the pinned
// "Pre-race takes" comment. Only from the game's button after the player confirms; after a tip, while open.
api.post('/take', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json({ error: 'Log in to post your take.' }, 401);
  const cleaned = cleanNote(((await c.req.json().catch(() => null)) as { note?: unknown } | null)?.note);
  if ('error' in cleaned) return c.json({ error: cleaned.error }, 400);

  const now = Date.now();
  const day = await resolveDay(now);
  const card = await ensureCard(day, now);
  const hasResult = (await redis.exists(keys.result(day))) > 0;
  if (cardStatus(card, hasResult, now) !== 'open') return c.json({ error: 'Tips are closed: takes are for before the race.' }, 409);

  const outcome = await postTake(day, userId, cleaned.note, now);
  if (!outcome.ok) return c.json({ error: outcome.error }, outcome.status);
  await count(day, 'takes');
  return c.json({ status: 'posted', commentId: outcome.commentId });
});

// POST /api/subscribe — the player tapped "Join r/… for tomorrow's race". Reddit allows this only on a tap.
api.post('/subscribe', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json({ ok: false, error: 'Log in to join the subreddit.' }, 401);
  try {
    await reddit.subscribeToCurrentSubreddit(); // no-op if already subscribed
  } catch (error) {
    console.error('[subscribe] failed:', error);
    // Reddit allows joining on a player's behalf only once the published app is approved. Until then, point
    // players at Reddit's own Join button instead of a "try again" that can't succeed.
    const notAllowed = /permission not granted/i.test(String(error));
    const sub = context.subredditName ? `r/${context.subredditName}` : 'the subreddit';
    return c.json(
      { ok: false, error: notAllowed ? `Tap Join at the top of ${sub} to follow the race.` : 'Could not join right now. Try again later.' },
      notAllowed ? 403 : 502
    );
  }
  await redis.hSet(keys.joined, { [userId]: String(Date.now()) });
  const day = await resolveDay(Date.now());
  await count(day, 'joins');
  return c.json({ ok: true, subreddit: context.subredditName ?? null });
});

// POST /api/mod/horse-setup — the Mod Studio saves one horse (moderators only). Body: horseId, reset?, name?,
// coat?, silk? (preset id or "#RRGGBB"), eyeColor?, eyeStyle?, bootColor?. Used from the next race day.
// A `build` in the body is ignored: stats are locked (looks only).
api.post('/mod/horse-setup', async (c) => {
  if (!context.userId || !(await isModerator())) return c.json({ ok: false, error: 'Only moderators can set up the horses.' }, 403);
  const body = (await c.req.json().catch(() => null)) as (HorseSetup & { horseId?: unknown; reset?: unknown }) | null;
  const id = Number(body?.horseId);
  const base = ROSTER.find((h) => h.id === id);
  if (!body || !base) return c.json({ ok: false, error: 'Unknown horse.' }, 400);
  const setups = await getSetups();

  if (body.reset === true) {
    await saveSetup(id, null);
    setups[id] = undefined;
  } else {
    const others = setUpField(setups).filter((h) => h.id !== id).map((h) => h.name);
    const named = cleanName(String(body.name ?? base.name), others);
    if ('error' in named) return c.json({ ok: false, error: named.error }, 400);
    // A player's bought name lasts one race day; never let it become the horse's permanent name by accident.
    const claimedToday = [...(await displayNames(await resolveDay(Date.now()))).values()];
    if (claimedToday.some((n) => n.toLowerCase() === named.name.toLowerCase())) {
      return c.json({ ok: false, error: "That's a player's bought name for today. Enter the horse's own name." }, 400);
    }
    // Refuse bad values instead of silently dropping them, so the studio never shows a look that wasn't saved.
    const bad =
      (body.coat !== undefined && !isHex(body.coat) && !COATS.some((x) => x.id === body.coat) && 'coat') ||
      (body.silk !== undefined && !isHex(body.silk) && !SILKS.some((x) => x.id === body.silk) && 'rider colour') ||
      (body.eyeColor !== undefined && !isHex(body.eyeColor) && 'eye colour') ||
      (body.bootColor !== undefined && !isHex(body.bootColor) && 'boot colour') ||
      (body.eyeStyle !== undefined && !isEyeStyle(body.eyeStyle) && 'eye style');
    if (bad) return c.json({ ok: false, error: `Invalid ${bad}.` }, 400);
    const setup = minimalSetup(id, {
      name: named.name,
      coat: body.coat,
      silk: body.silk,
      eyeColor: body.eyeColor,
      eyeStyle: body.eyeStyle,
      bootColor: body.bootColor,
    });
    await saveSetup(id, setup);
    setups[id] = setup ?? undefined;
  }

  const field = setUpField(setups);
  console.log(`[horses] studio: slot ${id} saved ${JSON.stringify(setups[id] ?? 'default')}`);
  const day = await resolveDay(Date.now());
  const todayCard = await ensureCard(day, Date.now());
  return c.json({
    ok: true,
    appliedImmediately: false,
    pendingHorses: pendingHorses(todayCard.horses, setups),
    message: `${body.reset === true ? `Horse ${id} reset to ${base.name}.` : `Saved ${field[id - 1].name}.`} Starts from the next race day.`,
  });
});

// POST /api/tip — lock in one tip per user per day. Body: Tip.
api.post('/tip', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json({ error: 'Log in to tip a horse.' }, 401);

  const tip = parseTip(await c.req.json().catch(() => null));
  if (!tip) return c.json({ error: 'Invalid tip.' }, 400);

  const now = Date.now();
  const day = await resolveDay(now);
  const card = await ensureCard(day, now);
  const hasResult = (await redis.exists(keys.result(day))) > 0;
  if (cardStatus(card, hasResult, now) !== 'open') {
    return c.json({ error: 'Tips for this race are closed.' }, 409);
  }

  // hSetNX checks and writes in one step, so a double tap can never record two tips.
  const record = { ...tip, at: now, ...(context.username ? { name: context.username } : {}) };
  const added = await redis.hSetNX(keys.tips(day), userId, JSON.stringify(record));
  if (!added) return c.json({ error: 'You have already locked in a tip for this race.' }, 409);

  // Live counters for the crowd view. The daily job recounts from `tips`, so a failure here can't corrupt results.
  await redis.hIncrBy(keys.counts(day), String(tip.horseId), 1);
  if (tip.action) {
    const key = tip.action.kind === 'carrot' ? keys.carrots(day) : keys.bells(day);
    await redis.hIncrBy(key, String(tip.action.horseId), 1);
  }
  await expireDayKeys(day);
  await count(day, 'tips');
  await count(day, tip.action ? (tip.action.kind === 'carrot' ? 'carrots' : 'bells') : 'noAction');
  await onTipped(day, userId); // +Hay and the daily streak; never fails the tip
  await journeyTipped(day, userId, tip); // Devvit Journeys; never fails the tip

  return c.json({ status: 'ok', message: 'Tip locked in!' });
});

// GET /api/crowd/:day — crowd picks; hidden until you've tipped (or the race has closed).
api.get('/crowd/:day', async (c) => {
  const day = parseDay(c.req.param('day'));
  if (!day) return c.json({ error: 'Invalid race day.' }, 400);

  const now = Date.now();
  const cardJson = await redis.get(keys.card(day));
  if (!cardJson) return c.json({ error: 'No race for that day.' }, 404);
  const card = JSON.parse(cardJson) as StoredCard;

  const hasResult = (await redis.exists(keys.result(day))) > 0;
  const tipped = context.userId ? Boolean(await redis.hGet(keys.tips(day), context.userId)) : false;
  if (!tipped && cardStatus(card, hasResult, now) === 'open') {
    return c.json({ error: 'Crowd picks are revealed after you tip.' }, 403);
  }

  return c.json(await crowdView(day, card));
});

// GET /api/result/:day — the stored race once it has run.
api.get('/result/:day', async (c) => {
  const day = parseDay(c.req.param('day'));
  if (!day) return c.json({ error: 'Invalid race day.' }, 400);
  const resultJson = await redis.get(keys.result(day));
  if (!resultJson) return c.json({ error: 'Race not yet run.' }, 404);
  const result = JSON.parse(resultJson) as RaceResult;

  // Personal part: how the caller's tip did. Absent if they didn't tip that day.
  if (context.userId) {
    const [tipRaw, pointsRaw] = await Promise.all([
      redis.hGet(keys.tips(day), context.userId),
      redis.hGet(keys.dayPoints(day), context.userId),
    ]);
    const tip = parseStoredTip(tipRaw);
    if (tip) {
      const myPoints = Number(pointsRaw) || 0;
      const cardJson = await redis.get(keys.card(day));
      const cardHorses = cardJson ? (JSON.parse(cardJson) as { horses: { id: number; name: string }[] }).horses : [];
      const claimed = await displayNames(day);
      const nameOf = (id: number) => claimed.get(id) ?? cardHorses.find((h) => h.id === id)?.name ?? ROSTER.find((h) => h.id === id)?.name ?? `#${id}`;
      const cardIds = cardHorses.length ? cardHorses.map((h) => h.id) : undefined;
      const whyMine = result.replay ? explainTip(result, nameOf(tip.horseId), tip.horseId, myPoints, cardIds, nameOf) : '';
      return c.json({ ...result, myPlace: result.order.indexOf(tip.horseId) + 1, myPoints, ...(whyMine ? { whyMine } : {}) });
    }
  }
  return c.json(result);
});

// GET /api/leaderboard — season top 10, the caller's rank, and each horse's record.
api.get('/leaderboard', async (c) => c.json<Leaderboard>(await getLeaderboard(context.userId)));

// POST /api/share — body { day }. Posts the caller's result AS THE USER, replying to the stickied results
// comment. Only ever called from the Share button after the player confirms (Devvit Rules: user actions).
api.post('/share', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json({ error: 'Log in to share your result.' }, 401);
  const body = await c.req.json().catch(() => null);
  const day = parseDay(String((body as { day?: unknown } | null)?.day));
  if (!day) return c.json({ error: 'Invalid race day.' }, 400);

  const outcome = await shareResult(day, userId, Date.now());
  if (!outcome.ok) return c.json({ error: outcome.error }, outcome.status);
  await count(day, 'shares');
  return c.json({ status: 'posted', commentId: outcome.commentId });
});

// POST /api/watched — body { day }. The player watched (or skipped) the replay; from now on show results directly.
api.post('/watched', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json({ error: 'Log in to save this.' }, 401);
  const body = await c.req.json().catch(() => null);
  const day = parseDay(String((body as { day?: unknown } | null)?.day));
  if (!day) return c.json({ error: 'Invalid race day.' }, 400);
  if (!(await redis.exists(keys.result(day)))) return c.json({ error: 'This race has not run yet.' }, 404);

  // Count once per player per race. Optional body.how: 'replay' | 'skip' (older clients send only the day).
  const first = await redis.hSetNX(keys.watched(day), userId, String(Date.now()));
  await redis.expire(keys.watched(day), DAY_DATA_TTL_SECONDS);
  if (first) {
    const how = (body as { how?: unknown } | null)?.how;
    await count(day, how === 'replay' ? 'replayWatched' : how === 'skip' ? 'replaySkipped' : 'resultsSeen');
    await journeyFinished(day, userId); // Devvit Journeys: the day is complete; never fails
  }
  return c.json({ watched: true });
});

// GET /api/flair — { enabled } (false unless the player switched it on).
api.get('/flair', async (c) => {
  const userId = context.userId;
  return c.json({ enabled: userId ? await getFlairOptIn(userId) : false });
});

// POST /api/flair — body { enabled: boolean }. Sets or removes the player's "Top Tipster" flair.
api.post('/flair', async (c) => {
  const { userId, username } = context;
  if (!userId || !username) return c.json({ error: 'Log in to change your flair.' }, 401);
  const enabled = ((await c.req.json().catch(() => null)) as { enabled?: unknown } | null)?.enabled;
  if (typeof enabled !== 'boolean') return c.json({ error: 'enabled must be true or false.' }, 400);
  await setFlairOptIn(userId, username, enabled);
  await count(await resolveDay(Date.now()), enabled ? 'flairOn' : 'flairOff');
  return c.json({ enabled });
});

// GET /api/stable?day=N — today's horse cosmetics (everyone sees them), plus the caller's Hay, streak and limits.
api.get('/stable', async (c) => {
  const day = parseDay(c.req.query('day')) ?? (await resolveDay(Date.now()));
  return c.json(await getStable(day, context.userId));
});

// POST /api/stable/starter-chest — one-time unconditional 100 Hay welcome gift per user.
api.post('/stable/starter-chest', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json({ error: 'Log in to claim your starter chest.' }, 401);
  const body = (await c.req.json().catch(() => null)) as { day?: unknown } | null;
  const day = parseDay(String(body?.day ?? '')) ?? (await resolveDay(Date.now()));
  return c.json(await claimStarterChest(day, userId));
});

// POST /api/stable/claim — body { day, horseId, slot: 'head'|'neck'|'hooves'|'name', accessoryId? }.
// Only for the race that is still open: the day comes from the post, the client's day must match it.
api.post('/stable/claim', async (c) => {
  const { userId, username } = context;
  if (!userId || !username) return c.json({ error: 'Log in to use the Stable Shop.' }, 401);
  const body = (await c.req.json().catch(() => null)) as
    | { day?: unknown; horseId?: unknown; slot?: unknown; accessoryId?: unknown }
    | null;
  if (!body || !isSlot(body.slot)) return c.json({ error: 'Invalid request.' }, 400);

  const now = Date.now();
  const day = await resolveDay(now);
  if (Number(body.day) !== day) return c.json({ error: 'That race day is over. Style the next one!' }, 409);
  const card = await ensureCard(day, now);
  const hasResult = (await redis.exists(keys.result(day))) > 0;
  if (cardStatus(card, hasResult, now) !== 'open') {
    return c.json({ error: "The race is closed. Style tomorrow's runners!" }, 409);
  }
  const horseId = Number(body.horseId);
  if (!card.horses.some((h) => h.id === horseId)) return c.json({ error: 'Unknown horse.' }, 400);

  const outcome = await claimStable({
    userId,
    username,
    day,
    horseId,
    slot: body.slot,
    accessoryId: typeof body.accessoryId === 'string' ? body.accessoryId : undefined,
  });
  if (!outcome.ok) return c.json({ error: outcome.error }, outcome.status);
  return c.json(outcome.state);
});

// ---- helpers ----

async function crowdView(day: number, card: StoredCard): Promise<CrowdView> {
  const [counts, carrots, bells, players] = await Promise.all([
    redis.hGetAll(keys.counts(day)),
    redis.hGetAll(keys.carrots(day)),
    redis.hGetAll(keys.bells(day)),
    redis.hLen(keys.tips(day)),
  ]);
  const aligned = (hash: Record<string, string>) => card.horses.map((h) => Number(hash[String(h.id)] ?? 0) || 0);
  const tipCounts = aligned(counts);
  return { players, share: crowdShares(tipCounts), carrots: aligned(carrots), bells: aligned(bells) };
}

async function expireDayKeys(day: number): Promise<void> {
  await Promise.all(
    [keys.tips(day), keys.counts(day), keys.carrots(day), keys.bells(day)].map((k) =>
      redis.expire(k, DAY_DATA_TTL_SECONDS)
    )
  );
}

function parseDay(value: string | undefined): number | null {
  const day = Number(value);
  return Number.isInteger(day) && day >= 1 ? day : null;
}

function parseStoredTip(value: string | null | undefined): Tip | undefined {
  if (!value) return undefined;
  try {
    return parseTip(JSON.parse(value)) ?? undefined;
  } catch {
    return undefined;
  }
}
