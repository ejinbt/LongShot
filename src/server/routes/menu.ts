import { Hono } from 'hono';
import type { MenuItemRequest, UiResponse } from '@devvit/web/shared';
import { context, redis, reddit } from '@devvit/web/server';
import { resolveDay } from '../core/card.ts';
import { keys } from '../core/keys.ts';
import { dayOfPost, ensureRacePost, featurePost, getLatestDay } from '../core/post.ts';
import { resetRace, runRace } from '../core/race.ts';
import { addTestBots, BOT_POOL } from '../core/bots.ts';
import { ensureResultsComment } from '../core/comments.ts';
import { describeTuning, getTuning, isPreset, setTuning } from '../core/tuning.ts';
import { TUNING_PRESETS } from '../../shared/engine.ts';
import { getDayStats, getErrors } from '../core/stats.ts';
import { getLaunchDate } from '../core/card.ts';
import { dateForDay, startOfUtcDate, utcDate } from '../../shared/day.ts';
import { dailyTick } from '../core/daily.ts';
import { restartDerby } from '../core/restart.ts';
import { grantTestHay } from '../core/stable.ts';
import { getSetups, saveSetup } from '../core/horseSetup.ts';
import { ROSTER } from '../../shared/roster.ts';
import {
  BUILDS, COATS, SILKS, DEFAULT_BUILD, DEFAULT_COAT, DEFAULT_SILK, NAME_MAX, NAME_MIN,
  buildOf, cleanName, coatOf, fieldWinRates, setUpField, silkOf, type HorseSetup,
} from '../../shared/builds.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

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

// ---- Moderator test tools: let us test a whole race day without waiting for 00:00 UTC ----

// On a race post: "Run this race now (test)". Closes tips early and runs the real race.
menu.post('/run-race', async (c) => {
  try {
    const { targetId } = await c.req.json<MenuItemRequest>();
    const day = await findDayOfPost(targetId);
    if (!day) return c.json<UiResponse>({ showToast: { text: 'This is not a Daily Derby race post.' } });

    const run = await runRace(day, Date.now());
    if (!run) return c.json<UiResponse>({ showToast: { text: 'This race is already running. Try again in a moment.' } });
    const winner = run.result.events.at(-1)?.text ?? 'Race finished.';
    const comment = await ensureResultsComment(day, Date.now()).catch((error) => {
      console.error(`[run-race] day ${day}: results comment failed`, error);
      return null;
    });
    console.log(`[run-race] day ${day} post ${targetId}: ${run.ran ? 'ran' : 'already ran'} (${run.result.tuning ?? 'default'}), order ${run.result.order.join(',')}, results comment ${comment ?? 'none'}`);
    return c.json<UiResponse>({
      showToast: { text: run.ran ? `Race Day ${day} run: ${winner} Reload the post to watch.` : `Race Day ${day} already ran.`, appearance: 'success' },
    });
  } catch (error) {
    console.error('Error running race:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to run the race.', appearance: 'neutral' } }, 400);
  }
});

// On a race post: "Reset this race (test)". Back to open with no tips; undoes points and form.
menu.post('/reset-race', async (c) => {
  try {
    const { targetId } = await c.req.json<MenuItemRequest>();
    const day = await findDayOfPost(targetId);
    if (!day) return c.json<UiResponse>({ showToast: { text: 'This is not a Daily Derby race post.' } });
    const reset = await resetRace(day);
    console.log(`[reset-race] day ${day} post ${targetId}: cleared ${reset.tips} tips, result ${reset.hadResult ? 'removed' : 'none'}`);
    return c.json<UiResponse>({
      showToast: { text: `Race Day ${day} reset: ${reset.tips} tips cleared. Reload the post.`, appearance: 'success' },
    });
  } catch (error) {
    console.error('Error resetting race:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to reset the race.', appearance: 'neutral' } }, 400);
  }
});

// On a race post: "Add 20 test bots (test)". Fake tipsters so we can see a busy crowd.
menu.post('/add-bots', async (c) => {
  try {
    const { targetId } = await c.req.json<MenuItemRequest>();
    const day = await findDayOfPost(targetId);
    if (!day) return c.json<UiResponse>({ showToast: { text: 'This is not a Daily Derby race post.' } });
    const bots = await addTestBots(day, Date.now());
    if (bots === 'closed') return c.json<UiResponse>({ showToast: { text: 'Tips are closed for this race. Reset it first.' } });
    console.log(`[add-bots] day ${day} post ${targetId}: +${bots.added} bots, ${bots.total} tips`);
    const text = bots.added > 0
      ? `Added ${bots.added} test bots: ${bots.total} players now. Reload the post.`
      : `All ${BOT_POOL} test bots have already tipped this race.`;
    return c.json<UiResponse>({ showToast: { text, appearance: 'success' } });
  } catch (error) {
    console.error('Error adding test bots:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to add test bots.', appearance: 'neutral' } }, 400);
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
        ` · ${s.shares} shares · flair +${s.flairOn}/-${s.flairOff}` +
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

// In the subreddit menu: "Game tuning (test)". Pick a preset (or custom numbers) for the NEXT races run.
menu.post('/tuning', async (c) => {
  const t = await getTuning();
  return c.json<UiResponse>({
    showForm: {
      name: 'tuningForm',
      form: {
        title: 'Game tuning (test)',
        description: `Now: ${describeTuning(t)}. Applies to races run from now on.`,
        acceptLabel: 'Apply',
        fields: [
          {
            type: 'select',
            name: 'preset',
            label: 'Preset',
            options: [
              ...Object.entries(TUNING_PRESETS).map(([name, p]) => ({
                label: `${name}: luck ${p.luck}, damping ${p.damping}, carrot ${p.carrot}, bell ${p.bell}`,
                value: name,
              })),
              { label: 'custom: use the numbers below', value: 'custom' },
            ],
            defaultValue: [t.preset],
          },
          // Text, not number: Devvit number fields accept whole numbers only (0.9 / 0.004 are rejected).
          { type: 'string', name: 'luck', label: 'Luck (day-form swing, default 0.9)', defaultValue: String(t.luck) },
          { type: 'string', name: 'damping', label: 'Damping (players for half-strength actions, default 10)', defaultValue: String(t.damping) },
          { type: 'string', name: 'carrot', label: 'Carrot strength (max extra stamina, default 3)', defaultValue: String(t.carrot) },
          { type: 'string', name: 'bell', label: 'Bell strength (max extra stumble per tick, default 0.008)', defaultValue: String(t.bell) },
        ],
      },
    },
  });
});

menu.post('/tuning-submit', async (c) => {
  try {
    type Field = string | number | undefined;
    const values = await c.req.json<{ preset?: string[] | string; luck?: Field; damping?: Field; carrot?: Field; bell?: Field }>();
    const picked = Array.isArray(values.preset) ? values.preset[0] : values.preset;
    const preset = isPreset(picked) ? picked : 'custom';
    // Blank or non-numeric boxes keep the current value (setTuning also clamps to safe ranges).
    const num = (v: Field) => {
      const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? '').replace(',', '.'));
      return Number.isFinite(n) ? n : undefined;
    };
    const custom = Object.fromEntries(
      (['luck', 'damping', 'carrot', 'bell'] as const).map((k) => [k, num(values[k])]).filter(([, v]) => v !== undefined)
    );
    const active = await setTuning(preset, custom);
    console.log(`[tuning] ${describeTuning(active)}`);
    return c.json<UiResponse>({ showToast: { text: `Tuning set: ${describeTuning(active)}`, appearance: 'success' } });
  } catch (error) {
    console.error('Error saving tuning:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to save tuning.', appearance: 'neutral' } }, 400);
  }
});

// In the subreddit menu: "Start next race day (test)". Creates the next day's post immediately.
menu.post('/next-day', async (c) => {
  try {
    const now = Date.now();
    const day = Math.max(await getLatestDay(), await resolveDay(now)) + 1;
    // Time skip: move the derby's start date back so that TODAY is race day `day` for the whole app
    // (countdown, daily job, forecast, "Create Daily Derby Post", pinning). Its tips close at the next 00:00 UTC.
    await redis.set(keys.launchDate, utcDate(startOfUtcDate(utcDate(now)) - (day - 1) * DAY_MS));
    const post = await ensureRacePost(day, now);
    if (!post) return c.json<UiResponse>({ showToast: { text: 'That post is being created. Try again in a moment.' } });
    console.log(`[next-day] day ${day}: post ${post.postId} (${post.created ? 'created' : 'existing'})`);
    return c.json<UiResponse>({
      showToast: { text: `Race Day ${day} is open.`, appearance: 'success' },
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.postId}`,
    });
  } catch (error) {
    console.error('Error starting next race day:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to start the next race day.', appearance: 'neutral' } }, 400);
  }
});

// In the subreddit menu: "Run daily job now (test)". Runs exactly what the 00:00 UTC cron runs and shows what it saw.
menu.post('/daily-now', async (c) => {
  const report = await dailyTick(Date.now());
  const summary = JSON.stringify(report);
  console.log(`[daily-now] ${summary}`);
  return c.json<UiResponse>({
    showForm: {
      name: 'statsForm',
      form: {
        title: 'Daily job report',
        description: 'The same work the scheduled job does every 5 minutes.',
        acceptLabel: 'Close',
        fields: [{ type: 'paragraph', name: 'stats', label: 'Report', defaultValue: JSON.stringify(report, null, 1), lineHeight: 12 }],
      },
    },
  });
});

// In the subreddit menu: "Restart derby from Day 1 (test)". Asks first; the form submit does the wipe.
menu.post('/restart', (c) =>
  c.json<UiResponse>({
    showForm: {
      name: 'restartForm',
      form: {
        title: 'Restart Daily Derby from Day 1?',
        description:
          'Deletes EVERY Daily Derby race post (and their comments) and all game data: tips, results, points, ' +
          'leaderboard, horse form, Hay, cosmetics, tuning. This cannot be undone. A fresh Race Day 1 opens today.',
        acceptLabel: 'Delete everything and restart',
        fields: [{ type: 'string', name: 'confirm', label: 'Type RESTART to confirm', required: true }],
      },
    },
  })
);

menu.post('/restart-submit', async (c) => {
  try {
    const { confirm } = await c.req.json<{ confirm?: string }>();
    if (String(confirm ?? '').trim().toUpperCase() !== 'RESTART') {
      return c.json<UiResponse>({ showToast: { text: 'Not restarted: type RESTART to confirm.' } });
    }
    const wiped = await restartDerby();
    const now = Date.now();
    const post = await ensureRacePost(await resolveDay(now), now);
    console.log(`[restart] deleted ${wiped.posts} posts, cleared days 1-${wiped.days}, new post ${post?.postId ?? 'pending'}`);
    return c.json<UiResponse>({
      showToast: { text: `Restarted: ${wiped.posts} posts deleted. Race Day 1 is open.`, appearance: 'success' },
      ...(post ? { navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.postId}` } : {}),
    });
  } catch (error) {
    console.error('Error restarting derby:', error);
    return c.json<UiResponse>({ showToast: { text: 'Restart failed. Check the logs.', appearance: 'neutral' } }, 400);
  }
});

// In the subreddit menu: "Give me 500 Hay (test)". Lets us try the Stable Shop without waiting days.
menu.post('/test-hay', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json<UiResponse>({ showToast: { text: 'Log in first.' } });
  const balance = await grantTestHay(userId, 500);
  console.log(`[test-hay] ${context.username ?? userId}: +500, now ${balance}`);
  return c.json<UiResponse>({ showToast: { text: `+500 Hay: you have ${balance}. Reload the post.`, appearance: 'success' } });
});

// On a race post: "Close tips in 5 minutes (test)". Moves the closing time forward so the SCHEDULED job
// (every 5 min) runs the race by itself: tests the automatic race without waiting for 00:00 UTC.
menu.post('/close-soon', async (c) => {
  try {
    const { targetId } = await c.req.json<MenuItemRequest>();
    const day = await findDayOfPost(targetId);
    if (!day) return c.json<UiResponse>({ showToast: { text: 'This is not a Daily Derby race post.' } });
    const raw = await redis.get(keys.card(day));
    if (!raw) return c.json<UiResponse>({ showToast: { text: 'This race has no card yet.' } });
    if (await redis.exists(keys.result(day))) return c.json<UiResponse>({ showToast: { text: 'This race already ran.' } });
    const card = JSON.parse(raw) as { closesAt: number };
    card.closesAt = Date.now() + 5 * 60_000;
    await redis.set(keys.card(day), JSON.stringify(card));
    await redis.expire(keys.card(day), 30 * 24 * 60 * 60);
    const at = new Date(card.closesAt).toISOString().slice(11, 16);
    console.log(`[close-soon] day ${day}: tips close at ${at} UTC`);
    return c.json<UiResponse>({
      showToast: { text: `Race Day ${day}: tips close at ${at} UTC. The daily job races it within 5 minutes after.`, appearance: 'success' },
    });
  } catch (error) {
    console.error('Error moving close time:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to change the closing time.', appearance: 'neutral' } }, 400);
  }
});

/** Day of one of our race posts. Posts created before the reverse lookup existed are found by scanning. */
async function findDayOfPost(postId: string): Promise<number | null> {
  const direct = await dayOfPost(postId);
  if (direct) return direct;
  const upTo = Math.max(await getLatestDay(), await resolveDay(Date.now())) + 1;
  for (let d = 1; d <= upTo; d++) {
    if ((await redis.get(keys.postId(d))) === postId) return d;
  }
  return null;
}

// ---- Moderator: "Set up the horses". Name, coat, rider colour and build (from fixed templates) per horse. ----
// Step 1 picks a horse, step 2 edits it, step 3 shows how the next field would race. Used from the next race day.

const horseLine = (h: { name: string; type?: string }) => `${h.name}${h.type ? ` (${h.type})` : ''}`;
const one = (v: string[] | string | undefined) => (Array.isArray(v) ? v[0] : v);

menu.post('/horses', async (c) => {
  const field = setUpField(await getSetups());
  return c.json<UiResponse>({
    showForm: {
      name: 'horsePickForm',
      form: {
        title: 'Set up the horses',
        description: "Name each horse, pick its coat, rider colour and build. Changes start from the next race day; today's race is not affected.",
        acceptLabel: 'Next',
        fields: [
          {
            type: 'select',
            name: 'horseId',
            label: 'Horse',
            options: field.map((h) => ({ label: horseLine(h), value: String(h.id) })),
            defaultValue: [String(field[0].id)],
            required: true,
          },
        ],
      },
    },
  });
});

menu.post('/horses-pick', async (c) => {
  const values = await c.req.json<{ horseId?: string[] | string }>();
  const id = Number(one(values.horseId));
  if (!ROSTER.some((h) => h.id === id)) return c.json<UiResponse>({ showToast: { text: 'Pick a horse first.' } });
  return c.json<UiResponse>(horseEditForm(id, (await getSetups())[id]));
});

function horseEditForm(id: number, setup: HorseSetup | undefined, error?: string, typedName?: string): UiResponse {
  const base = ROSTER.find((h) => h.id === id)!;
  return {
    showForm: {
      name: 'horseEditForm',
      form: {
        title: `Horse ${id}: ${setup?.name ?? base.name}`,
        description: error
          ? `⚠ ${error}`
          : `Default: ${base.name}. The build sets the stats: each build is one of the six balanced horses.`,
        acceptLabel: 'Save',
        fields: [
          { type: 'select', name: 'horseId', label: 'Horse slot', options: [{ label: `Horse ${id}`, value: String(id) }], defaultValue: [String(id)], required: true },
          { type: 'string', name: 'name', label: `Name (${NAME_MIN}-${NAME_MAX} characters)`, defaultValue: typedName ?? setup?.name ?? base.name },
          { type: 'select', name: 'build', label: 'Build (stats)', options: BUILDS.map((b) => ({ label: `${b.label}: ${b.about}`, value: b.id })), defaultValue: [buildOf(id, setup).id] },
          { type: 'select', name: 'coat', label: 'Coat colour', options: COATS.map((x) => ({ label: x.label, value: x.id })), defaultValue: [coatOf(id, setup).id] },
          { type: 'select', name: 'silk', label: 'Rider colour', options: SILKS.map((x) => ({ label: x.label, value: x.id })), defaultValue: [silkOf(id, setup).id] },
          { type: 'boolean', name: 'reset', label: 'Reset this horse to its default', defaultValue: false },
        ],
      },
    },
  };
}

menu.post('/horses-save', async (c) => {
  try {
    type Values = { horseId?: string[] | string; name?: string; build?: string[] | string; coat?: string[] | string; silk?: string[] | string; reset?: boolean };
    const values = await c.req.json<Values>();
    const id = Number(one(values.horseId));
    const base = ROSTER.find((h) => h.id === id);
    if (!base) return c.json<UiResponse>({ showToast: { text: 'Unknown horse.' } });
    const setups = await getSetups();

    if (values.reset) {
      await saveSetup(id, null);
      setups[id] = undefined;
    } else {
      const others = setUpField(setups).filter((h) => h.id !== id).map((h) => h.name);
      const named = cleanName(String(values.name ?? ''), others);
      const draft: HorseSetup = { build: one(values.build), coat: one(values.coat), silk: one(values.silk) };
      if ('error' in named) return c.json<UiResponse>(horseEditForm(id, { ...setups[id], ...draft }, named.error, String(values.name ?? '')));
      // Store only what differs from the default, so a default horse stays default if we retune a build later.
      const setup: HorseSetup = {
        ...(named.name !== base.name ? { name: named.name } : {}),
        ...(draft.build && draft.build !== DEFAULT_BUILD[id] && BUILDS.some((b) => b.id === draft.build) ? { build: draft.build } : {}),
        ...(draft.coat && draft.coat !== DEFAULT_COAT[id] && COATS.some((x) => x.id === draft.coat) ? { coat: draft.coat } : {}),
        ...(draft.silk && draft.silk !== DEFAULT_SILK[id] && SILKS.some((x) => x.id === draft.silk) ? { silk: draft.silk } : {}),
      };
      const empty = Object.keys(setup).length === 0;
      await saveSetup(id, empty ? null : setup);
      setups[id] = empty ? undefined : setup;
    }

    // How the next field would race, so a lopsided field is visible before it goes live (a warning, not a block).
    const field = setUpField(setups).map(({ startForm: _s, ...h }) => ({ ...h, form: [] as number[] }));
    const rates = fieldWinRates(field);
    const lines = field.map((h, i) => `${horseLine(h)}: wins ${Math.round(rates[i] * 100)}%`);
    const top = Math.max(...rates);
    const low = Math.min(...rates);
    const note =
      top > 0.35
        ? `⚠ ${field[rates.indexOf(top)].name} would win ${Math.round(top * 100)}% of races: predictable. Give another horse a build that can beat it.`
        : low < 0.05
          ? `⚠ ${field[rates.indexOf(low)].name} would almost never win (${Math.round(low * 100)}%).`
          : 'Balanced: every horse has days it can win.';
    console.log(`[horses] slot ${id} saved: ${JSON.stringify(setups[id] ?? 'default')}; field ${lines.join(' · ')}`);
    return c.json<UiResponse>({
      showForm: {
        name: 'horseSavedForm',
        form: {
          title: values.reset ? `Horse ${id} reset to ${base.name}` : `Saved horse ${id}`,
          description: `Used from the next race day. ${note}`,
          acceptLabel: 'Close',
          fields: [{ type: 'paragraph', name: 'field', label: 'Win chances over all tracks and distances, no crowd', defaultValue: lines.join('\n'), lineHeight: 8 }],
        },
      },
    });
  } catch (error) {
    console.error('Error saving horse setup:', error);
    return c.json<UiResponse>({ showToast: { text: 'Failed to save the horse.', appearance: 'neutral' } }, 400);
  }
});

menu.post('/horses-close', (c) => c.json<UiResponse>({}));
