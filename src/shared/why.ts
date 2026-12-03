// src/shared/why.ts — "Why it happened": 2-3 plain, TRUE lines about a finished race, and one line about
// the player's own tip. The crowd line comes from a counterfactual re-run: the same seed without any carrots
// or bells. The engine draws the same random numbers either way, so that re-run is exactly "this race, no crowd".
// Pure and deterministic. Never mentions the viewer's pick in `explainRace` (same text for everyone).
// `explainTip` states the result plainly, with the TRUE margin and how the horse ran ("a nose behind
// Lady Zoom", "5th at the final stretch"): facts only, never "so close" or "try again".

import { DEFAULT_TUNING, simulateRace, type Conditions, type Effects, type Tuning } from './engine.ts';
import type { Horse, RaceResult } from './types.ts';
import { gapBetween } from './replay.ts';

export type WhyContext = {
  /** Today's horses, with today's display names (claimed names included). */
  horses: readonly Horse[];
  conditions: Conditions;
  effects: Effects;
  seed: number;
  tuning?: Tuning;
  /** Tips per horse (aligned with `horses`). With it, an upset gets a line on why the crowd's favourite lost. */
  tips?: readonly number[];
};

const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
const GOING = { muddy: 'mud', snow: 'snow', night: 'night lights' } as const;
const FIT_KEY = { muddy: 'mud', snow: 'snow', night: 'night' } as const;
const FURLONGS = 6;

export function explainRace(result: RaceResult, ctx: WhyContext): string[] {
  const replay = result.replay;
  if (!replay || result.order.length < 2) return [];
  const { horses, conditions } = ctx;
  const idx = (id: number) => horses.findIndex((h) => h.id === id);
  const name = (id: number) => horses[idx(id)]?.name ?? `#${id}`;
  const w = result.order[0];
  const winner = horses[idx(w)];
  const lines: string[] = [];

  // 1. Why this horse: the conditions that suited it.
  const fit = conditions.track === 'dry' ? undefined : FIT_KEY[conditions.track];
  if (fit && winner[fit] === 'loves') lines.push(`${winner.name} loves the ${GOING[conditions.track as keyof typeof GOING]}.`);
  else if (conditions.dist === 'sprint' && winner.speed >= 4) lines.push(`A sprint suits ${winner.name}'s speed.`);
  else if (conditions.dist === 'marathon' && winner.stamina >= 4) lines.push(`${winner.name} has the stamina for a marathon.`);
  else if (conditions.dist === 'mile' && winner.speed >= 3 && winner.stamina >= 3 && winner.speed + winner.stamina >= 7) lines.push(`${winner.name} has the speed and stamina for a mile.`);
  else {
    // Otherwise, the strongest horse the going beat.
    const hater = fit ? result.order.slice(2).find((id) => horses[idx(id)]?.[fit] === 'hates' && horses[idx(id)].speed >= 4) : undefined;
    lines.push(hater ? `${name(hater)} hates the ${GOING[conditions.track as keyof typeof GOING]} and never got going.` : `${winner.name} had a good day.`);
  }

  // 2. How it was won: the running shape.
  lines.push(shape(result, idx(w), horses));

  // 3. An upset: why the crowd's favourite didn't win.
  const upset = favouriteLine(result, ctx, idx);
  if (upset) lines.push(upset);

  // 4. What the crowd did, measured against the same race without carrots and bells.
  const crowd = crowdLine(result, ctx, idx, name);
  if (crowd) lines.push(crowd);
  return lines;
}

/** The crowd's favourite = the most-tipped horse (a clear single one, with at least 3 tippers). */
const MIN_TIPS_FOR_FAVOURITE = 3;

/** When the favourite lost: the plainest TRUE reason, from its profile and how it actually ran. */
function favouriteLine(result: RaceResult, ctx: WhyContext, idx: (id: number) => number): string | null {
  const tips = ctx.tips;
  if (!tips || tips.reduce((a, b) => a + b, 0) < MIN_TIPS_FOR_FAVOURITE) return null;
  const top = Math.max(...tips);
  if (top <= 0 || tips.filter((t) => t === top).length > 1) return null;
  const fi = tips.indexOf(top);
  const fav = ctx.horses[fi];
  if (!fav || result.order[0] === fav.id) return null;
  const place = result.order.indexOf(fav.id);
  const lead = `The crowd's favourite, ${fav.name}, finished ${PLACE[place]}`;
  const { track, dist, crowd } = ctx.conditions;
  const fit = track === 'dry' ? undefined : FIT_KEY[track];
  if (fit && fav[fit] === 'hates') return `${lead}: it hates the ${GOING[track as keyof typeof GOING]}.`;
  if (dist === 'sprint' && fav.speed <= 2) return `${lead}: too slow for a sprint.`;
  if (dist === 'marathon' && fav.stamina <= 2) return `${lead}: not enough stamina for a marathon.`;
  if (crowd === 'loud' && fav.nerves === 'nervous') return `${lead}: the loud crowd rattled it.`;
  const s = result.replay;
  if (s && s.phases.stretch < s.finishTick) {
    const was = rankOf(result.frames[s.phases.stretch], fi);
    if (was <= 2 && place + 1 > was) return `${lead}: it was ${was === 1 ? 'leading' : '2nd'} at the final stretch and faded.`;
  }
  return `${lead}. Favourites win about half the time: every race has some luck in it.`;
}

/**
 * One plain line about the player's tip: where it finished, how close, how it ran, what it scored.
 * `cardIds` = horse ids in card order (the frames' order); without it, only place and points.
 */
export function explainTip(result: RaceResult, horseName: string, horseId: number, points: number, cardIds?: readonly number[], names?: (id: number) => string): string {
  const place = result.order.indexOf(horseId);
  if (place < 0) return '';
  const pts = place <= 2 && points > 0 ? `, +${points} points` : '';
  const detail = cardIds && result.replay ? tipDetail(result, horseId, place, cardIds, names ?? ((id) => `#${id}`)) : {};
  if (place === 0) return `Your tip, ${horseName}: won${detail.won ?? ''}${pts}.${detail.run ?? ''}`;
  const head = place <= 2 ? `placed ${PLACE[place]}` : `finished ${PLACE[place]}`;
  return `Your tip, ${horseName}: ${head}${detail.gap ?? ''}${pts}.${detail.run ?? ''}`;
}

/** Close margins and the run itself, only when they're worth saying. */
function tipDetail(result: RaceResult, horseId: number, place: number, cardIds: readonly number[], names: (id: number) => string) {
  const i = cardIds.indexOf(horseId);
  const out: { won?: string; gap?: string; run?: string } = {};
  if (i < 0) return out;
  const s = result.replay!;
  if (place === 0) {
    if (s.margin.lengths < 1) out.won = ` by ${s.margin.text}${s.photo ? ' in a photo finish' : ''}`;
  } else {
    const aheadId = result.order[place - 1];
    const gap = gapBetween(result.frames, i, cardIds.indexOf(aheadId));
    // Within a length of the horse in front: say exactly how close (true margin, nothing more).
    if (gap && gap.lengths < 1) out.gap = `, ${gap.text} behind ${names(aheadId)}`;
  }
  // How it ran: a big move or a fade from the final stretch to the line.
  const stretch = s.phases.stretch;
  if (stretch < s.finishTick) {
    const was = rankOf(result.frames[stretch], i);
    const now = place + 1;
    if (was - now >= 2) out.run = ` ${names(horseId)} was ${PLACE[was - 1]} at the final stretch.`;
    else if (now - was >= 2) out.run = ` ${names(horseId)} was ${was === 1 ? 'leading' : PLACE[was - 1]} at the final stretch.`;
  }
  return out;
}

// ---------- helpers ----------

function shape(result: RaceResult, wi: number, horses: readonly Horse[]): string {
  const { frames } = result;
  const s = result.replay!;
  const end = s.finishTick;
  const winnerName = horses[wi].name;
  // The tick the winner took the lead for good.
  let since = end;
  while (since > 0 && leaderOf(frames[since - 1]) === wi) since--;
  if (since <= s.phases.order) return `${winnerName} went to the front early and was never caught.`;
  const stretchLeader = leaderOf(frames[s.phases.stretch]);
  if (stretchLeader !== wi && s.phases.stretch < end) {
    const rank = rankOf(frames[s.phases.stretch], wi);
    return `${winnerName} was ${PLACE[rank - 1]} at the final stretch and ran down ${horses[stretchLeader].name}.`;
  }
  const furlong = Math.min(FURLONGS, Math.floor((Math.max(...frames[since]) / 1000) * FURLONGS) + 1);
  if (furlong === 1) return `${winnerName} went to the front early and was never caught.`;
  return `${winnerName} took the lead in furlong ${furlong} of ${FURLONGS} and held it.`;
}

function crowdLine(result: RaceResult, ctx: WhyContext, idx: (id: number) => number, name: (id: number) => string): string | null {
  const { carrots, bells } = ctx.effects;
  const total = (a: readonly number[]) => a.reduce((x, y) => x + (y > 0 ? y : 0), 0);
  if (total(carrots) + total(bells) === 0) return null;

  const zeros = ctx.horses.map(() => 0);
  const without = simulateRace(ctx.horses, ctx.conditions, { carrots: zeros, bells: zeros, players: ctx.effects.players }, ctx.seed, ctx.tuning ?? DEFAULT_TUNING);
  const place = (order: number[], id: number) => order.indexOf(id) + 1;
  const c = (id: number) => carrots[idx(id)] ?? 0;
  const b = (id: number) => bells[idx(id)] ?? 0;
  const w = result.order[0];
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const crowds = (n: number, word: string) => (n === 1 ? `A single ${word}` : `The crowd's ${n} ${word}s`);

  if (without.order[0] !== w) {
    const was = without.order[0];
    if (c(w) > 0) return `${crowds(c(w), 'carrot')} won it: without them, ${name(w)} finishes ${PLACE[place(without.order, w) - 1]}.`;
    if (b(was) > 0) return `The bells stopped ${name(was)}: without the ${plural(b(was), 'bell')}, ${name(was)} wins.`;
    return `The crowd changed the winner: without carrots and bells, ${name(was)} wins.`;
  }
  // Same winner: the biggest real change the crowd made to a horse it targeted.
  let best: { id: number; from: number; to: number } | null = null;
  for (const id of result.order) {
    if (c(id) + b(id) === 0) continue;
    const from = place(without.order, id);
    const to = place(result.order, id);
    if (from !== to && (!best || Math.abs(from - to) > Math.abs(best.from - best.to))) best = { id, from, to };
  }
  if (best) {
    const { id, from, to } = best;
    if (to < from && c(id) > 0) return `${crowds(c(id), 'carrot')} lifted ${name(id)} from ${PLACE[from - 1]} to ${PLACE[to - 1]}.`;
    if (to > from && b(id) > 0) return `${b(id) === 1 ? 'A single bell' : `The ${b(id)} bells`} cost ${name(id)}: ${PLACE[to - 1]} instead of ${PLACE[from - 1]}.`;
  }
  if (b(w) > 0) return `${name(w)} won through ${plural(b(w), 'bell')}.`;
  const same = without.order.every((id, i) => id === result.order[i]);
  const parts = [total(carrots) ? plural(total(carrots), 'carrot') : '', total(bells) ? plural(total(bells), 'bell') : ''].filter(Boolean);
  return `${parts.join(' and ')} from the crowd, but ${total(carrots) + total(bells) === 1 ? 'it' : 'they'} didn't change the ${same ? 'finish' : 'winner'}.`;
}

function leaderOf(frame: number[]): number {
  let best = 0;
  for (let i = 1; i < frame.length; i++) if (frame[i] > frame[best]) best = i;
  return best;
}

function rankOf(frame: number[], i: number): number {
  let rank = 1;
  for (let j = 0; j < frame.length; j++) if (frame[j] > frame[i] || (frame[j] === frame[i] && j < i)) rank++;
  return rank;
}
