// src/shared/roster.ts — The six runners. Stats are game balance; silks match the UI.
// Changing a stat changes race outcomes: re-run `npm run test:unit` (balance test) afterwards.

import type { Horse } from './types.ts';

export type RosterHorse = Omit<Horse, 'form'> & {
  /** Fictional backstory form shown before any real races have been run. */
  startForm: number[];
};

export const ROSTER: readonly RosterHorse[] = [
  // Names and mud/snow/night fits match the UI in src/client/sprites/horses.ts. Keep them in sync.
  { id: 1, name: 'Duke Thunder', speed: 5, stamina: 2, mud: 'hates', snow: 'hates', night: 'loves', nerves: 'calm', silk: '#E63946', startForm: [1, 4, 2] },
  { id: 2, name: 'Bella Rose', speed: 2, stamina: 4, mud: 'loves', snow: 'loves', night: 'neutral', nerves: 'calm', silk: '#457B9D', startForm: [3, 1, 1] },
  { id: 3, name: 'Sir Biscuit', speed: 3, stamina: 3, mud: 'loves', snow: 'loves', night: 'hates', nerves: 'nervous', silk: '#E9C46A', startForm: [2, 5, 2] },
  { id: 4, name: 'Lady Zoom', speed: 4, stamina: 3, mud: 'neutral', snow: 'neutral', night: 'loves', nerves: 'calm', silk: '#F4A261', startForm: [1, 2, 3] },
  { id: 5, name: 'King Midnight', speed: 2, stamina: 5, mud: 'neutral', snow: 'neutral', night: 'loves', nerves: 'calm', silk: '#2A9D8F', startForm: [4, 3, 4] },
  { id: 6, name: 'Starlight Prism', speed: 4, stamina: 4, mud: 'hates', snow: 'neutral', night: 'neutral', nerves: 'nervous', silk: '#9B5DE5', startForm: [5, 1, 6] },
];

export const HORSE_IDS: readonly number[] = ROSTER.map((h) => h.id);

export const isHorseId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && HORSE_IDS.includes(value);

/** Form pills shown on the card: the most recent finishes, newest last. */
export const FORM_LENGTH = 5;
