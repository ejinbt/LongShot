// Pure replay playback director (U2 & U3).
// Converts fixed 33ms timer steps into monotonic frame indices using server-provided pace segments.

import type { ReplayPhase, ReplayPhaseStarts, ReplayScript } from '../../shared/types.js';

export type PaceSegment = ReplayScript['pace'][number];

export const REPLAY_STEP_MS = 33;

export const PHASE_ORDER: readonly ReplayPhase[] = ['gate', 'order', 'settle', 'move', 'stretch', 'wire'] as const;

export const PHASE_LABELS: Record<ReplayPhase, string> = {
  gate: 'AT THE GATE',
  order: 'EARLY',
  settle: 'SETTLING',
  move: 'THE MOVE',
  stretch: 'FINAL STRETCH',
  wire: 'AT THE WIRE',
};

/**
 * Returns the exact fractional frame position (0 .. totalTicks - 1) and active playback rate
 * at floating-point timer step `stepFloat` (for smooth 60fps sub-frame interpolation).
 */
export function exactTickAt(
  stepFloat: number,
  pace: readonly PaceSegment[] | undefined,
  totalTicks: number
): { tick: number; rate: number } {
  if (totalTicks <= 0) return { tick: 0, rate: 1 };
  const maxTick = totalTicks - 1;
  if (stepFloat <= 0) {
    const firstRate = pace && pace.length > 0 && pace[0].rate > 0 ? pace[0].rate : 1;
    return { tick: 0, rate: firstRate };
  }

  if (!pace || pace.length === 0) {
    return { tick: Math.min(maxTick, stepFloat), rate: 1 };
  }

  let remainingSteps = stepFloat;
  let lastRate = 1;

  for (const seg of pace) {
    const segTicks = Math.max(0, seg.to - seg.from);
    if (segTicks === 0) continue;
    const rate = seg.rate > 0 ? seg.rate : 1;
    lastRate = rate;
    const segSteps = segTicks / rate;

    if (remainingSteps < segSteps) {
      const tick = Math.min(maxTick, Math.max(0, seg.from + remainingSteps * rate));
      return { tick, rate };
    }
    remainingSteps -= segSteps;
  }

  return { tick: maxTick, rate: lastRate };
}

/**
 * Linearly interpolates all horse positions at a fractional tick for liquid-smooth 60fps playback
 * (especially during 0.25x–0.5x slow-motion stretches). Never alters positions at integer ticks.
 */
export function interpolatePositions(
  frames: readonly (readonly number[])[],
  exactTick: number
): number[] {
  if (frames.length === 0) return [0, 0, 0, 0, 0, 0];
  const clamped = Math.max(0, Math.min(frames.length - 1, exactTick));
  const t0 = Math.floor(clamped);
  const t1 = Math.min(frames.length - 1, t0 + 1);
  const frac = clamped - t0;
  const f0 = frames[t0];
  if (t0 === t1 || frac <= 0.0001) return [...f0];
  const f1 = frames[t1];
  const out = new Array<number>(f0.length);
  for (let i = 0; i < f0.length; i++) {
    out[i] = f0[i] + (f1[i] - f0[i]) * frac;
  }
  return out;
}

/**
 * Returns the frame index (0 .. totalTicks - 1) to display at timer step `step`.
 * Monotonic, never exceeds totalTicks - 1, and falls back to 1 tick/step when pace is absent.
 */
export function tickAt(
  step: number,
  pace: readonly PaceSegment[] | undefined,
  totalTicks: number
): number {
  return Math.floor(exactTickAt(step, pace, totalTicks).tick);
}

/**
 * Builds a fluid, energetic broadcast pace curve for Replay mode:
 * - Full-speed gallop (~0.82x-1.0x) from the gates through the backstretch so horses fly across the turf
 * - Fast driving stretch (~0.72x-0.82x) building momentum into the final furlong
 * - True slow-motion payoff strictly at the wire (0.30x on photo finish, 0.50x on clear win)
 * Uses only real server ReplayScript phases/finishTick/photo and never alters positions or order.
 */
export function buildCinematicPace(
  replay: ReplayScript | undefined,
  totalTicks: number
): PaceSegment[] | undefined {
  if (!replay || totalTicks <= 0) return undefined;
  const { phases, finishTick, photo } = replay;
  const finishEnd = Math.min(totalTicks, finishTick + 1);
  const segs: PaceSegment[] = [];

  const pushSeg = (from: number, to: number, rate: number) => {
    const a = Math.max(0, Math.min(totalTicks, from));
    const b = Math.max(a, Math.min(totalTicks, to));
    if (b > a) segs.push({ from: a, to: b, rate });
  };

  const stretchStart = Math.min(finishEnd, Math.max(0, phases.stretch));
  const wireStart = Math.min(finishEnd, Math.max(stretchStart, phases.wire));

  // Gear 1 (0 .. stretchStart): full energetic gallop (~9-10.5s, zero sluggishness)
  const normalTicks = stretchStart;
  const normalRate =
    normalTicks > 0 ? Math.max(0.82, Math.min(1.0, (normalTicks * REPLAY_STEP_MS) / 9800)) : 0.9;
  pushSeg(0, stretchStart, Math.round(normalRate * 100) / 100);

  // Gear 2 (stretchStart .. wireStart): driving surge into the final furlong
  const stretchRate = photo ? 0.72 : 0.82;
  pushSeg(stretchStart, wireStart, stretchRate);

  // Gear 3 (wireStart .. finishEnd): true slow-mo contrast right at the finish wire
  const wireRate = photo ? 0.30 : 0.50;
  pushSeg(wireStart, finishEnd, wireRate);

  // Winner gallop past the wire
  if (finishEnd < totalTicks) {
    pushSeg(finishEnd, totalTicks, 1.25);
  }

  return segs.length > 0 ? segs : replay.pace;
}

/** Total 33ms timer steps required to play through the entire pace schedule. */
export function totalStepsFor(
  pace: readonly PaceSegment[] | undefined,
  totalTicks: number
): number {
  if (totalTicks <= 0) return 0;
  if (!pace || pace.length === 0) return totalTicks;
  let steps = 0;
  for (const seg of pace) {
    const segTicks = Math.max(0, seg.to - seg.from);
    if (segTicks <= 0) continue;
    const rate = seg.rate > 0 ? seg.rate : 1;
    steps += segTicks / rate;
  }
  return Math.ceil(steps);
}

/** Returns the active ReplayPhase for `tick` given monotonic phase start ticks. */
export function phaseAtTick(
  tick: number,
  phases: ReplayPhaseStarts | undefined
): ReplayPhase | null {
  if (!phases) return null;
  let active: ReplayPhase = 'gate';
  for (const phase of PHASE_ORDER) {
    if (tick >= phases[phase]) {
      active = phase;
    }
  }
  return active;
}
