// src/server/core/comments.ts — The app's stickied results comment, and players sharing their result under it.
// Devvit Rules (User Actions): score comments are posted by the user, only from an explicit button,
// as a reply to a single stickied comment.

import { context, redis, reddit } from '@devvit/web/server';
import type { T1, T3 } from '@devvit/web/shared';
import type { RaceResult } from '../../shared/types.ts';
import { crowdShares, pointsFor } from '../../shared/engine.ts';
import { ROSTER } from '../../shared/roster.ts';
import { parseTip } from '../../shared/tip.ts';
import { DAY_DATA_TTL_SECONDS, keys } from './keys.ts';
import { displayNames } from './stable.ts';
import { takeText } from '../../shared/take.ts';

const CLAIM_TIMEOUT_MS = 2 * 60 * 1000;
const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

/** Horse names as raced that day: the card's names (the moderator's setup), claimed Stable Shop names win. */
async function namesFor(day: number): Promise<(id: number) => string> {
  const claimed = await displayNames(day);
  const card = await redis.get(keys.card(day));
  const onCard = new Map<number, string>(card ? (JSON.parse(card) as { horses: { id: number; name: string }[] }).horses.map((h) => [h.id, h.name]) : []);
  return (id) => claimed.get(id) ?? onCard.get(id) ?? ROSTER.find((h) => h.id === id)?.name ?? `Horse ${id}`;
}

/**
 * Posts (once) the app's results comment on `day`'s race post and stickies it.
 * Safe to call any number of times, concurrently. Returns the comment id, or null if not possible yet.
 */
export async function ensureResultsComment(day: number, now: number): Promise<T1 | null> {
  const existing = await redis.get(keys.resultComment(day));
  if (existing) return existing as T1;

  const [resultJson, postId] = await Promise.all([redis.get(keys.result(day)), redis.get(keys.postId(day))]);
  if (!resultJson || !postId) return null; // race hasn't run, or the day has no post

  const claimed = await redis.hSetNX(keys.commentClaims, String(day), String(now));
  if (!claimed) {
    const since = Number(await redis.hGet(keys.commentClaims, String(day)));
    if (!(now - since > CLAIM_TIMEOUT_MS)) return null;
    await redis.hSet(keys.commentClaims, { [String(day)]: String(now) });
  }

  try {
    const raced = await redis.get(keys.resultComment(day));
    if (raced) return raced as T1;

    const result = JSON.parse(resultJson) as RaceResult;
    const comment = await reddit.submitComment({ id: postId as T3, text: await resultsText(day, result) });
    // Stored before stickying: a failed sticky must never cause a second results comment.
    await redis.set(keys.resultComment(day), comment.id);
    await redis.expire(keys.resultComment(day), DAY_DATA_TTL_SECONDS);
    try {
      await comment.distinguish(true);
    } catch (error) {
      console.error(`[results-comment] day ${day}: posted but could not sticky`, error);
    }
    await replyCalledIt(day, result.order[0]);
    return comment.id;
  } finally {
    await redis.hDel(keys.commentClaims, [String(day)]);
  }
}

async function resultsText(day: number, result: RaceResult): Promise<string> {
  const counts = await redis.hGetAll(keys.counts(day));
  const players = Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const winner = result.order[0];
  const horseName = await namesFor(day);
  const cardJson = await redis.get(keys.card(day));
  const stories = cardJson ? ((JSON.parse(cardJson) as { headlines?: string[] }).headlines ?? []) : [];
  const backed = players > 0 ? Math.round((100 * (Number(counts[String(winner)]) || 0)) / players) : 0;
  const calledIt = (await correctTakes(day, winner)).map((t) => t.name);

  // Everything that gives the result away is in Reddit spoiler tags (>!…!<), so the replay isn't spoiled.
  const crowdLine =
    players === 0
      ? 'Nobody tipped this one.'
      : `>!${backed === 0 ? 'Nobody saw it coming: ' : ''}${backed}% of ${players} tipsters backed the winner.!<`;

  return [
    `🏆 **Race Day ${day} results** (watch the race in the post first, or tap to reveal)`,
    '',
    ...(stories.length ? [`The story going in: ${stories.join(' · ')}`, ''] : []),
    `Winner: >!${horseName(winner)}, ${result.margin}${result.replay?.photo ? ' (photo finish 📸)' : ''}!<`,
    '',
    crowdLine,
    '',
    ...(calledIt.length ? [`🎯 Called it in their pre-race take: >!${calledItText(calledIt)}!<`, ''] : []),
    `Full order: >!${result.order.map((id, i) => `${PLACE[i]} ${horseName(id)}`).join(' · ')}!<`,
    '',
    ...(result.why?.length ? ['**Why it happened**', '', ...result.why.map((line) => `- >!${line}!<`), ''] : []),
    '*Reply to this comment with your result using the Share button in the game. Free prediction game, points only.*',
  ].join('\n');
}

export type ShareOutcome =
  | { ok: true; commentId: T1 }
  | { ok: false; status: 400 | 404 | 409; error: string };

/** Posts the caller's result for `day` as a reply to the results comment, as the user. One share per race. */
export async function shareResult(day: number, userId: string, now: number): Promise<ShareOutcome> {
  const resultJson = await redis.get(keys.result(day));
  if (!resultJson) return { ok: false, status: 404, error: 'This race has not run yet.' };

  const tipJson = await redis.hGet(keys.tips(day), userId);
  const tip = tipJson ? safeTip(tipJson) : null;
  if (!tip) return { ok: false, status: 400, error: 'You did not tip this race.' };

  // Claim the share BEFORE posting: hSetNX lets exactly one request through, so a double tap or a
  // retry can never post two comments. Released again if posting fails.
  if (!(await redis.hSetNX(keys.shares(day), userId, 'pending'))) {
    return { ok: false, status: 409, error: 'You already shared your result for this race.' };
  }
  await redis.expire(keys.shares(day), DAY_DATA_TTL_SECONDS);
  try {
    return await postShare(day, userId, tip.horseId, resultJson, now);
  } catch (error) {
    await redis.hDel(keys.shares(day), [userId]);
    throw error;
  }
}

/**
 * Posts a reply as the player. Until the published app is approved, Reddit quietly posts "as the user"
 * comments from the app account instead, so the player's name is added to the text when that happens.
 */
async function replyAsPlayer(parent: string, text: string) {
  const comment = await reddit.submitComment({ id: parent as T1, text, runAs: 'USER' });
  const me = context.username;
  if (me && comment.authorName && comment.authorName.toLowerCase() !== me.toLowerCase()) {
    try {
      await comment.edit({ text: `**${me}:** ${text}` });
    } catch (error) {
      console.error('[comments] could not add the player name to an app-posted reply', error);
    }
  }
  return comment;
}

async function postShare(day: number, userId: string, horseId: number, resultJson: string, now: number): Promise<ShareOutcome> {
  const parent = await ensureResultsComment(day, now);
  if (!parent) {
    await redis.hDel(keys.shares(day), [userId]);
    return { ok: false, status: 409, error: 'The results comment is being posted. Try again in a moment.' };
  }

  const result = JSON.parse(resultJson) as RaceResult;
  const place = result.order.indexOf(horseId);
  const points = Number(await redis.hGet(keys.dayPoints(day), userId)) || pointsFor(place, await shareOf(day, horseId));

  // The text is built here from stored data, never taken from the client.
  const horseName = await namesFor(day);
  const text = `I tipped **${horseName(horseId)}** on Race Day ${day}: >!finished ${PLACE[place] ?? '?'}, +${points} points!< 🐎`;
  const comment = await replyAsPlayer(parent, text);

  await redis.hSet(keys.shares(day), { [userId]: comment.id });
  console.log(`[share] day ${day}: ${context.username ?? userId} shared ${comment.id}`);
  return { ok: true, commentId: comment.id };
}

/** TEST TOOL support: removes the results comment so a reset race can post a fresh one. */
export async function deleteResultsComment(day: number): Promise<void> {
  const id = await redis.get(keys.resultComment(day));
  if (id) {
    try {
      await (await reddit.getCommentById(id as T1)).delete();
    } catch (error) {
      console.error(`[results-comment] day ${day}: could not delete ${id}`, error);
    }
  }
  await redis.del(keys.resultComment(day), keys.shares(day));
  await redis.hDel(keys.commentClaims, [String(day)]);
}

async function shareOf(day: number, horseId: number): Promise<number> {
  const counts = await redis.hGetAll(keys.counts(day));
  const ids = ROSTER.map((h) => h.id);
  return crowdShares(ids.map((id) => Number(counts[String(id)]) || 0))[ids.indexOf(horseId)] ?? 0;
}

function safeTip(json: string) {
  try {
    return parseTip(JSON.parse(json));
  } catch {
    return null;
  }
}

// ---------- Pre-race takes ----------
// A player's take is posted AS THE PLAYER, only from the game's button, after they tipped, while tips are open,
// as a reply to the app's pinned "Pre-race takes" comment (the same single-parent rule as Share).

/** Most "✅ Called it" replies the app posts per race (best effort, so a big day can't flood the thread). */
const CALLED_IT_REPLIES = 10;

export type TakeOutcome = { ok: true; commentId: T1 } | { ok: false; status: 400 | 404 | 409; error: string };

/** Posts (once) the app's pinned takes comment on `day`'s race post. Returns its id, or null if not possible yet. */
async function ensureTakesComment(day: number, now: number): Promise<T1 | null> {
  const existing = await redis.get(keys.takesComment(day));
  if (existing) return existing as T1;
  const postId = await redis.get(keys.postId(day));
  if (!postId) return null;
  const field = `takes:${day}`;
  if (!(await redis.hSetNX(keys.commentClaims, field, String(now)))) {
    const since = Number(await redis.hGet(keys.commentClaims, field));
    if (!(now - since > CLAIM_TIMEOUT_MS)) return null;
    await redis.hSet(keys.commentClaims, { [field]: String(now) });
  }
  try {
    const raced = await redis.get(keys.takesComment(day));
    if (raced) return raced as T1;
    const comment = await reddit.submitComment({
      id: postId as T3,
      text: [
        `🏇 **Race Day ${day}: pre-race takes**`,
        '',
        'Who wins, and why? Tip in the game, then tap **Post your take**: it replies here.',
        'After the race, the results comment names everyone who called the winner.',
        '',
        '*Free prediction game, points only.*',
      ].join('\n'),
    });
    await redis.set(keys.takesComment(day), comment.id);
    await redis.expire(keys.takesComment(day), DAY_DATA_TTL_SECONDS);
    try {
      await comment.distinguish(true); // pinned until the results comment takes the pin
    } catch (error) {
      console.error(`[takes] day ${day}: posted but could not pin`, error);
    }
    return comment.id;
  } finally {
    await redis.hDel(keys.commentClaims, [field]);
  }
}

/** Posts the caller's take for `day`. The caller checked the race is open; the tip is read here. */
export async function postTake(day: number, userId: string, note: string, now: number): Promise<TakeOutcome> {
  const tipJson = await redis.hGet(keys.tips(day), userId);
  const tip = tipJson ? safeTip(tipJson) : null;
  if (!tip) return { ok: false, status: 400, error: 'Tip a horse first, then post your take.' };

  // Claim first: a double tap can never post two takes. Released if posting fails.
  if (!(await redis.hSetNX(keys.takes(day), userId, 'pending'))) {
    return { ok: false, status: 409, error: 'You already posted your take for this race.' };
  }
  await redis.expire(keys.takes(day), DAY_DATA_TTL_SECONDS);
  try {
    const parent = await ensureTakesComment(day, now);
    if (!parent) {
      await redis.hDel(keys.takes(day), [userId]);
      return { ok: false, status: 409, error: 'The takes thread is being set up. Try again in a moment.' };
    }
    const name = await namesFor(day);
    const text = takeText({
      horseName: name(tip.horseId),
      ...(tip.action ? { action: { kind: tip.action.kind, horseName: name(tip.action.horseId) } } : {}),
      ...(note ? { note } : {}),
    });
    const comment = await replyAsPlayer(parent, text);
    await redis.hSet(keys.takes(day), { [userId]: comment.id });
    console.log(`[takes] day ${day}: ${context.username ?? userId} posted ${comment.id}`);
    return { ok: true, commentId: comment.id };
  } catch (error) {
    await redis.hDel(keys.takes(day), [userId]);
    throw error;
  }
}

/** Players whose take backed the winner, oldest take first. */
async function correctTakes(day: number, winner: number): Promise<{ userId: string; name: string; commentId: string }[]> {
  const posted = Object.entries(await redis.hGetAll(keys.takes(day))).filter(([, c]) => c && c !== 'pending');
  if (posted.length === 0) return [];
  const tips = await redis.hMGet(keys.tips(day), posted.map(([u]) => u));
  const out: { userId: string; name: string; commentId: string; at: number }[] = [];
  posted.forEach(([userId, commentId], i) => {
    const raw = tips[i];
    if (!raw) return;
    try {
      const rec = JSON.parse(raw) as { horseId?: number; name?: string; at?: number };
      if (rec.horseId === winner && rec.name) out.push({ userId, name: `u/${rec.name}`, commentId, at: rec.at ?? 0 });
    } catch {
      // a corrupt tip can't break the results comment
    }
  });
  return out.sort((a, b) => a.at - b.at);
}

function calledItText(names: string[]): string {
  const shown = names.slice(0, 8);
  return shown.join(', ') + (names.length > shown.length ? ` and ${names.length - shown.length} more` : '');
}

/** "✅ Called it" under the first few correct takes (Reddit notifies them: a reason to come back). */
async function replyCalledIt(day: number, winner: number): Promise<void> {
  try {
    const name = await namesFor(day);
    for (const t of (await correctTakes(day, winner)).slice(0, CALLED_IT_REPLIES)) {
      await reddit
        .submitComment({ id: t.commentId as T1, text: `🏁 Race Day ${day} result (tap to reveal): >!✅ Called it! ${name(winner)} won.!<` })
        .catch((error) => console.error(`[takes] day ${day}: called-it reply failed`, error));
    }
  } catch (error) {
    console.error(`[takes] day ${day}: called-it replies failed`, error); // never breaks the results comment
  }
}
