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
 * Returns the frame index (0 .. totalTicks - 1) to display at timer step `step`.
 * Monotonic, never exceeds totalTicks - 1, and falls back to 1 tick/step when pace is absent.
 */
export function tickAt(
  step: number,
  pace: readonly PaceSegment[] | undefined,
  totalTicks: number
): number {
  if (totalTicks <= 0) return 0;
  const maxTick = totalTicks - 1;
  if (step <= 0) return 0;

  if (!pace || pace.length === 0) {
    return Math.min(maxTick, Math.floor(step));
  }

  let remainingSteps = step;
  let currentTick = 0;

  for (const seg of pace) {
    const segTicks = Math.max(0, seg.to - seg.from);
    if (segTicks === 0) continue;
    const rate = seg.rate > 0 ? seg.rate : 1;
    const segSteps = segTicks / rate;

    if (remainingSteps < segSteps) {
      currentTick = seg.from + remainingSteps * rate;
      return Math.min(maxTick, Math.max(0, Math.floor(currentTick)));
    }
    remainingSteps -= segSteps;
    currentTick = seg.to;
  }

  return maxTick;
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
