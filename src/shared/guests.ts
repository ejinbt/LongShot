// src/shared/guests.ts — The twelve guest horses that rotate into the daily field (see rotation.ts).
// Names, stats and colours match Alen's pixel art in src/client/sprites/guest-horses.ts (the client picks a
// guest's sprite by its exact name). guests.test.ts fails if the two lists drift apart.
// Stats are game balance: changing one changes which fields get picked and how races go.

import type { Horse } from './types.ts';

export type GuestHorse = Omit<Horse, 'id' | 'form' | 'mood' | 'type' | 'coat' | 'guest'> & {
  /** Permanent identity: the guest's form history is stored under this id, never under the lane it runs in. */
  guest: string;
  coat: string;
};

export const GUESTS: readonly GuestHorse[] = [
  { guest: 'sunday-fanfare', name: 'Sunday Fanfare', speed: 4, stamina: 3, mud: 'neutral', snow: 'hates', night: 'loves', nerves: 'calm', coat: '#6D2055', silk: '#FFD05B' },
  { guest: 'mr-overtime', name: 'Mr. Overtime', speed: 3, stamina: 5, mud: 'loves', snow: 'neutral', night: 'neutral', nerves: 'calm', coat: '#356B9D', silk: '#F79A38' },
  { guest: 'lucky-persimmon', name: 'Lucky Persimmon', speed: 2, stamina: 5, mud: 'neutral', snow: 'loves', night: 'neutral', nerves: 'calm', coat: '#ED842D', silk: '#195E64' },
  { guest: 'kite-runner', name: 'Kite Runner', speed: 5, stamina: 2, mud: 'hates', snow: 'hates', night: 'loves', nerves: 'nervous', coat: '#252A35', silk: '#E4492E' },
  { guest: 'paper-lantern', name: 'Paper Lantern', speed: 3, stamina: 4, mud: 'neutral', snow: 'loves', night: 'neutral', nerves: 'calm', coat: '#A47CC7', silk: '#EBC656' },
  { guest: 'miss-matchstick', name: 'Miss Matchstick', speed: 5, stamina: 2, mud: 'neutral', snow: 'hates', night: 'neutral', nerves: 'nervous', coat: '#DC3B3F', silk: '#54B6A4' },
  { guest: 'pocket-rocket', name: 'Pocket Rocket', speed: 5, stamina: 1, mud: 'hates', snow: 'neutral', night: 'neutral', nerves: 'nervous', coat: '#E8CB55', silk: '#4F43A1' },
  { guest: 'marble-riot', name: 'Marble Riot', speed: 3, stamina: 3, mud: 'loves', snow: 'neutral', night: 'neutral', nerves: 'nervous', coat: '#FAF4DF', silk: '#CE4F91' },
  { guest: 'velvet-relay', name: 'Velvet Relay', speed: 3, stamina: 5, mud: 'neutral', snow: 'neutral', night: 'loves', nerves: 'calm', coat: '#9A355A', silk: '#53B5D5' },
  { guest: 'captain-sidewind', name: 'Captain Sidewind', speed: 4, stamina: 4, mud: 'hates', snow: 'neutral', night: 'neutral', nerves: 'calm', coat: '#428A56', silk: '#E5AB57' },
  { guest: 'juniper-jinx', name: 'Juniper Jinx', speed: 2, stamina: 4, mud: 'loves', snow: 'loves', night: 'hates', nerves: 'calm', coat: '#35A6A9', silk: '#A54964' },
  { guest: 'cloud-receipt', name: 'Cloud Receipt', speed: 2, stamina: 5, mud: 'neutral', snow: 'loves', night: 'hates', nerves: 'calm', coat: '#ECA7B5', silk: '#2C526A' },
];

export const guestById = (id: string | undefined): GuestHorse | undefined => GUESTS.find((g) => g.guest === id);

/** Short build line for the card, like the regulars' ("Snow stayer", "Night sprinter"). */
export function guestType(g: GuestHorse): string {
  const base = g.speed >= 5 ? 'sprinter' : g.stamina >= 5 ? 'stayer' : g.speed >= 4 ? 'fast starter' : 'all-rounder';
  const loves = g.mud === 'loves' ? 'Mud' : g.snow === 'loves' ? 'Snow' : g.night === 'loves' ? 'Night' : '';
  const label = loves ? `${loves} ${base}` : base;
  return label.charAt(0).toUpperCase() + label.slice(1);
}
