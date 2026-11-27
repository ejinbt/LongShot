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
