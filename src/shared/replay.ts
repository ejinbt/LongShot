// src/shared/replay.ts — The replay "director": reads a finished race and decides how to PRESENT it
// (playback speed, phases, photo finish, margin words, which crowd moments get a cut-in).
// Pure and deterministic. It never changes the race: positions, order and finish times come from the engine.

import type { RaceEvent, ReplayMargin, ReplayMoment, ReplayPhaseStarts, ReplayScript } from './types.ts';

/** The client advances the replay once per STEP_MS (see src/client/game.ts). */
export const STEP_MS = 33;
const RACE_LENGTH = 1000;
/** Race units in one horse length (same as the engine). */
const LENGTH_UNITS = 16;

/** Where each phase starts, by the LEADER's position (0..1000). */
const PHASE_AT = { order: 50, settle: 200, move: 450, stretch: 750, wire: 950 } as const;

/** Replay length targets (seconds of race, before the finish freeze). Close races get more time. */
export const REPLAY_SECONDS = { runaway: 30, close: 40 } as const;
/** Margin (lengths) at or above which a race counts as a runaway, and at or below which it is "close". */
const RUNAWAY_LENGTHS = 5;
const CLOSE_LENGTHS = 0.25;
/** Share of the target time spent in each part of the race. */
const TIME_SHARE = { gate: 0.1, middle: 0.42, stretch: 0.23, wire: 0.25 } as const;
/** In a photo finish, the last ticks before the line play this slow. */
const PHOTO_SLOW_TICKS = 4;
const PHOTO_SLOW_RATE = 0.25;
/** After the winner crosses, the stragglers come home quickly. */
const TAIL_RATE = 3;
const RATE_LIMITS: [number, number] = [0.15, 3];
/** A margin under this many lengths is a photo finish (nose or short head). */
const PHOTO_LENGTHS = 0.15;
/** A finish closer than this (lengths) gets the slow-motion close-up on the two horses at the line. */
const CLOSE_FINISH_LENGTHS = 0.5;
/** The close-up covers the last ticks before the winner crosses (about the last 3 lengths). */
const CLOSE_FINISH_TICKS = 12;
/** Crowd cut-ins per race, at most. */
const MAX_MOMENTS = 2;
/** Places a moment changed are measured this many ticks later. */
const MOMENT_WINDOW = 40;

export type ReplayInput = {
  frames: number[][];
  events: RaceEvent[];
  /** Horse ids, aligned with the positions in each frame. */
  horseIds: number[];
  /** Crowd counts per horse index (same order as horseIds). */
  carrots: number[];
  bells: number[];
  /** The engine's exact (fractional) finish tick per horse. Frames stop at the line, so they can't give this. */
  finishTimes: number[];
};

export function buildReplay(input: ReplayInput): ReplayScript {
  const { frames } = input;
  const last = frames.length - 1;
  const finishes = input.horseIds.map((_, i) => (Number.isFinite(input.finishTimes[i]) ? input.finishTimes[i] : Infinity));
  const ranked = input.horseIds.map((_, i) => i).sort((a, b) => finishes[a] - finishes[b] || a - b);
  const winner = ranked[0];
  const finishTick = Math.min(last, Math.ceil(finishes[winner]));

  const margin = marginOf(frames, finishes[winner], ranked[1]);
  const photo = margin.lengths < PHOTO_LENGTHS;
  const phases = phaseStarts(frames, finishTick);
  const lastLeadChangeTick = lastLeadChange(frames, finishTick);
  const moments = pickMoments(input, finishTick);

  const target = targetSeconds(margin.lengths);
  const pace = buildPace(phases, finishTick, last, target, photo);
  const closeFinish =
    ranked.length > 1 && margin.lengths < CLOSE_FINISH_LENGTHS
      ? { from: Math.max(0, finishTick - CLOSE_FINISH_TICKS), to: finishTick, horseIds: [input.horseIds[winner], input.horseIds[ranked[1]]] as [number, number] }
      : undefined;
  return {
    finishTick, phases, ...(lastLeadChangeTick !== undefined ? { lastLeadChangeTick } : {}), photo, margin, moments, pace,
    ...(closeFinish ? { closeFinish } : {}),
  };
}

/** Seconds a replay takes to play with this pace (steps of STEP_MS). */
export function replaySeconds(pace: ReplayScript['pace']): number {
  return (pace.reduce((s, seg) => s + (seg.to - seg.from) / seg.rate, 0) * STEP_MS) / 1000;
}

// ---------- margin ----------

/** UK margin words, in lengths. */
export function marginWords(lengths: number): ReplayMargin {
  const l = Math.max(0, lengths);
  const m = (kind: ReplayMargin['kind'], text: string): ReplayMargin => ({ kind, lengths: round2(l), text });
  if (!Number.isFinite(l) || l > 30) return m('distance', 'a distance');
  if (l < 0.075) return m('nose', 'a nose');
  if (l < 0.15) return m('short-head', 'a short head');
  if (l < 0.25) return m('head', 'a head');
  if (l < 0.4) return m('neck', 'a neck');
  if (l < 0.625) return m('half', 'half a length');
  if (l < 0.875) return m('three-quarters', 'three-quarters of a length');
  if (l < 1.25) return m('length', 'a length');
  const halves = Math.round(l * 2) / 2;
  const whole = Math.floor(halves);
  const text = l > 10 ? `${Math.round(l)} lengths` : `${whole}${halves % 1 ? '½' : ''} lengths`;
  return m('lengths', text);
}

function marginOf(frames: number[][], winnerTime: number, second: number | undefined): ReplayMargin {
  if (second === undefined) return marginWords(Infinity);
  const behind = RACE_LENGTH - positionAt(frames, second, winnerTime);
  return marginWords(behind / LENGTH_UNITS);
}

// ---------- phases ----------

function phaseStarts(frames: number[][], finishTick: number): ReplayPhaseStarts {
  const at = (p: number) => {
    const t = frames.findIndex((f) => Math.max(...f) >= p);
    return t < 0 ? finishTick : Math.min(t, finishTick);
  };
  return { gate: 0, order: at(PHASE_AT.order), settle: at(PHASE_AT.settle), move: at(PHASE_AT.move), stretch: at(PHASE_AT.stretch), wire: at(PHASE_AT.wire) };
}

function lastLeadChange(frames: number[][], finishTick: number): number | undefined {
  let leader = leaderOf(frames[Math.min(20, finishTick)]);
  let changed: number | undefined;
  for (let t = 21; t <= finishTick; t++) {
    const l = leaderOf(frames[t]);
    if (l !== leader) {
      leader = l;
      changed = t;
    }
  }
  return changed;
}

// ---------- crowd moments ----------

function pickMoments(input: ReplayInput, finishTick: number): ReplayMoment[] {
  const candidates: ReplayMoment[] = [];
  for (const ev of input.events) {
    if (!ev.kind || ev.horseId === undefined || ev.t > finishTick) continue;
    const i = input.horseIds.indexOf(ev.horseId);
    if (i < 0) continue;
    const later = Math.min(input.frames.length - 1, ev.t + MOMENT_WINDOW);
    const before = rankOf(input.frames[ev.t], i);
    const after = rankOf(input.frames[later], i);
    const gained = ev.kind === 'carrot' ? before - after : after - before; // places won / places lost
    const count = (ev.kind === 'carrot' ? input.carrots[i] : input.bells[i]) ?? 0;
    candidates.push({ t: ev.t, horseId: ev.horseId, kind: ev.kind, count, gained: Math.max(0, gained) });
  }
  return candidates
    .sort((a, b) => b.gained - a.gained || a.t - b.t)
    .slice(0, MAX_MOMENTS)
    .sort((a, b) => a.t - b.t);
}

// ---------- pace ----------

function targetSeconds(lengths: number): number {
  if (lengths >= RUNAWAY_LENGTHS) return REPLAY_SECONDS.runaway;
  if (lengths <= CLOSE_LENGTHS) return REPLAY_SECONDS.close;
  const k = (lengths - CLOSE_LENGTHS) / (RUNAWAY_LENGTHS - CLOSE_LENGTHS);
  return REPLAY_SECONDS.close + k * (REPLAY_SECONDS.runaway - REPLAY_SECONDS.close);
}

function buildPace(p: ReplayPhaseStarts, finishTick: number, last: number, target: number, photo: boolean): ReplayScript['pace'] {
  const parts: { from: number; to: number; share: number }[] = [
    { from: 0, to: p.order, share: TIME_SHARE.gate },
    { from: p.order, to: p.stretch, share: TIME_SHARE.middle },
    { from: p.stretch, to: p.wire, share: TIME_SHARE.stretch },
    { from: p.wire, to: finishTick + 1, share: TIME_SHARE.wire },
  ];
  const pace: ReplayScript['pace'] = [];
  for (const part of parts) {
    const ticks = part.to - part.from;
    if (ticks <= 0) continue;
    const rate = clamp((ticks * STEP_MS) / (part.share * target * 1000), RATE_LIMITS);
    pace.push({ from: part.from, to: part.to, rate: round2(rate) });
  }
  if (photo) {
    // Split the last few ticks before the line off into extra-slow motion.
    const slowFrom = Math.max(p.wire, finishTick + 1 - PHOTO_SLOW_TICKS);
    const lastSeg = pace[pace.length - 1];
    if (lastSeg && slowFrom > lastSeg.from) {
      lastSeg.to = slowFrom;
      pace.push({ from: slowFrom, to: finishTick + 1, rate: PHOTO_SLOW_RATE });
    } else if (lastSeg) {
      lastSeg.rate = Math.min(lastSeg.rate, PHOTO_SLOW_RATE);
    }
  }
  if (last + 1 > finishTick + 1) pace.push({ from: finishTick + 1, to: last + 1, rate: TAIL_RATE });
  return pace;
}

// ---------- helpers ----------

/** Position of horse i at fractional tick `time` (linear between frames). */
/**
 * How far horse `behind` was from the line when horse `ahead` crossed it, as margin words
 * ("a nose", "2½ lengths"). Frame indices are card order. Undefined if `ahead` never finished.
 */
export function gapBetween(frames: number[][], behind: number, ahead: number): ReplayMargin | undefined {
  const t = frames.findIndex((f) => f[ahead] >= RACE_LENGTH);
  if (t < 0) return undefined;
  const prev = t > 0 ? frames[t - 1][ahead] : 0;
  const step = frames[t][ahead] - prev;
  const time = t - 1 + (step > 0 ? (RACE_LENGTH - prev) / step : 1);
  return marginWords((RACE_LENGTH - positionAt(frames, behind, Math.max(0, time))) / LENGTH_UNITS);
}

function positionAt(frames: number[][], i: number, time: number): number {
  if (!Number.isFinite(time)) return frames[frames.length - 1][i];
  const t0 = Math.max(0, Math.min(frames.length - 1, Math.floor(time)));
  const t1 = Math.min(frames.length - 1, t0 + 1);
  const f = time - t0;
  return frames[t0][i] + (frames[t1][i] - frames[t0][i]) * f;
}

function leaderOf(frame: number[]): number {
  let best = 0;
  for (let i = 1; i < frame.length; i++) if (frame[i] > frame[best]) best = i;
  return best;
}

/** 1 = leading. Ties go to the lower index (same as the running-order strip). */
function rankOf(frame: number[], i: number): number {
  let rank = 1;
  for (let j = 0; j < frame.length; j++) if (frame[j] > frame[i] || (frame[j] === frame[i] && j < i)) rank++;
  return rank;
}

function clamp(x: number, [lo, hi]: [number, number]): number {
  return Math.min(hi, Math.max(lo, x));
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
