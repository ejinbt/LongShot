// src/server/core/tuning.ts — TEST TOOL: the game-feel settings races use, switchable live by a moderator.
// Each result records the tuning it ran with. Before submission, pick a preset, make it DEFAULT_TUNING
// in the engine, and remove the "Game tuning (test)" menu item.

import { redis } from '@devvit/web/server';
import { DEFAULT_TUNING, TUNING_LIMITS, TUNING_PRESETS, type Tuning, type TuningPreset } from '../../shared/engine.ts';
import { keys } from './keys.ts';

export type ActiveTuning = Tuning & { preset: TuningPreset | 'custom' };

export async function getTuning(): Promise<ActiveTuning> {
  const raw = await redis.get(keys.tuning);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<ActiveTuning>;
      // A named preset always uses today's numbers from the engine, so retuning a preset in code takes effect.
      const tuning = isPreset(parsed.preset) ? { ...TUNING_PRESETS[parsed.preset] } : clampTuning({ ...DEFAULT_TUNING, ...parsed });
      return { ...tuning, preset: parsed.preset ?? 'custom' };
    } catch {
      // fall through to the default
    }
  }
  return { ...DEFAULT_TUNING, preset: 'medium' };
}

export async function setTuning(preset: TuningPreset | 'custom', custom: Partial<Tuning>): Promise<ActiveTuning> {
  const base = preset === 'custom' ? { ...(await getTuning()), ...custom } : TUNING_PRESETS[preset];
  const active: ActiveTuning = { ...clampTuning(base), preset };
  await redis.set(keys.tuning, JSON.stringify(active));
  return active;
}

export function isPreset(value: unknown): value is TuningPreset {
  return typeof value === 'string' && value in TUNING_PRESETS;
}

export function describeTuning(t: ActiveTuning): string {
  return `${t.preset}: luck ${t.luck}, damping ${t.damping}, carrot ${t.carrot}, bell ${t.bell}`;
}

function clampTuning(t: Tuning): Tuning {
  const out = { ...t };
  for (const k of Object.keys(TUNING_LIMITS) as (keyof Tuning)[]) {
    const [lo, hi] = TUNING_LIMITS[k];
    const v = Number(out[k]);
    out[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : DEFAULT_TUNING[k];
  }
  return out;
}
