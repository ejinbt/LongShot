// src/shared/tip.ts — Validates tips coming from the client. Anything unexpected is rejected, never "fixed".

import type { Tip } from './types.ts';
import { isHorseId } from './roster.ts';

export function parseTip(body: unknown): Tip | null {
  if (!body || typeof body !== 'object') return null;
  const { horseId, action } = body as Record<string, unknown>;
  if (!isHorseId(horseId)) return null;
  if (action === undefined || action === null) return { horseId };
  if (typeof action !== 'object') return null;
  const { kind, horseId: target } = action as Record<string, unknown>;
  if ((kind !== 'carrot' && kind !== 'bell') || !isHorseId(target)) return null;
  return { horseId, action: { kind, horseId: target } };
}
