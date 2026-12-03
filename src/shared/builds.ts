// src/shared/builds.ts — What a moderator can change about the six horses: name, coat colour, rider (silk)
// colour, eyes and boots. Looks only: the stats are locked to each slot's own build (decided 1 Dec), so a mod can
// never make a horse stronger or weaker and the field stays the balanced one we tested (with the guests rotating
// in for variety). Pure: used by the server (card, menu) and the tests.

import type { Horse, PendingHorse } from './types.ts';
import { ROSTER, type RosterHorse } from './roster.ts';
import { winChances } from './engine.ts';
import { isOffensive } from './profanity.ts';

type Stats = Pick<Horse, 'speed' | 'stamina' | 'mud' | 'snow' | 'night' | 'nerves'>;

export interface Build extends Stats {
  id: string;
  /** Short type shown on the card ("Sprinter"). */
  label: string;
  /** One line for the moderator form and the card. */
  about: string;
}

/** The six builds. Each one is a default horse's stats, so a field of all six is the balanced default field. */
export const BUILDS: readonly Build[] = [
  { id: 'sprinter', label: 'Sprinter', about: 'speed 5, stamina 2; loves night, hates mud and snow', speed: 5, stamina: 2, mud: 'hates', snow: 'hates', night: 'loves', nerves: 'calm' },
  { id: 'mudlark', label: 'Mud & snow stayer', about: 'speed 2, stamina 4; loves mud and snow', speed: 2, stamina: 4, mud: 'loves', snow: 'loves', night: 'neutral', nerves: 'calm' },
  { id: 'scrapper', label: 'Nervy mudder', about: 'speed 3, stamina 3; loves mud and snow, hates night, nervous', speed: 3, stamina: 3, mud: 'loves', snow: 'loves', night: 'hates', nerves: 'nervous' },
  { id: 'nightflyer', label: 'Night flyer', about: 'speed 4, stamina 3; loves night', speed: 4, stamina: 3, mud: 'neutral', snow: 'neutral', night: 'loves', nerves: 'calm' },
  { id: 'stayer', label: 'Marathon stayer', about: 'speed 2, stamina 5; loves night', speed: 2, stamina: 5, mud: 'neutral', snow: 'neutral', night: 'loves', nerves: 'calm' },
  { id: 'star', label: 'Dry-track star', about: 'speed 4, stamina 4; hates mud, nervous', speed: 4, stamina: 4, mud: 'hates', snow: 'neutral', night: 'neutral', nerves: 'nervous' },
];

/** Default build of each horse slot (horse id -> build id). */
export const DEFAULT_BUILD: Record<number, string> = { 1: 'sprinter', 2: 'mudlark', 3: 'scrapper', 4: 'nightflyer', 5: 'stayer', 6: 'star' };

export interface Colour {
  id: string;
  label: string;
  hex: string;
}

/** Coat colours. The first six are the default horses' coats (same hex as the pixel art). */
export const COATS: readonly Colour[] = [
  { id: 'bay', label: 'Bay', hex: '#943F24' },
  { id: 'grey', label: 'Grey', hex: '#959DA4' },
  { id: 'palomino', label: 'Palomino', hex: '#CC8D44' },
  { id: 'chestnut', label: 'Chestnut', hex: '#A65332' },
  { id: 'black', label: 'Black', hex: '#16161C' },
  { id: 'pink', label: 'Pink', hex: '#FCD6EC' },
  { id: 'white', label: 'White', hex: '#EDEAE4' },
  { id: 'brown', label: 'Dark brown', hex: '#5A3A28' },
  { id: 'dun', label: 'Dun', hex: '#B89A6A' },
  { id: 'cream', label: 'Cream', hex: '#E8D7B0' },
  { id: 'blue', label: 'Blue (fantasy)', hex: '#5B7FD6' },
  { id: 'green', label: 'Green (fantasy)', hex: '#4E9A5B' },
];

/** Rider (silk) colours. The first six are the default riders' silks (same hex as the pixel art). */
export const SILKS: readonly Colour[] = [
  { id: 'red', label: 'Red', hex: '#C83232' },
  { id: 'blue', label: 'Blue', hex: '#3B6E94' },
  { id: 'gold', label: 'Gold', hex: '#D9A638' },
  { id: 'orange', label: 'Orange', hex: '#E37C34' },
  { id: 'teal', label: 'Teal', hex: '#238073' },
  { id: 'purple', label: 'Purple', hex: '#B048D6' },
  { id: 'green', label: 'Green', hex: '#2F8A3E' },
  { id: 'black', label: 'Black', hex: '#1E1E24' },
  { id: 'white', label: 'White', hex: '#F2F0EA' },
  { id: 'pink', label: 'Pink', hex: '#E85A9B' },
  { id: 'navy', label: 'Navy', hex: '#1F2F5C' },
  { id: 'yellow', label: 'Yellow', hex: '#F2D13A' },
];

/** Default coat and silk of each horse slot. */
export const DEFAULT_COAT: Record<number, string> = { 1: 'bay', 2: 'grey', 3: 'palomino', 4: 'chestnut', 5: 'black', 6: 'pink' };
export const DEFAULT_SILK: Record<number, string> = { 1: 'red', 2: 'blue', 3: 'gold', 4: 'orange', 5: 'teal', 6: 'purple' };

/** Eye looks the Mod Studio offers. */
export const EYE_STYLES = ['classic', 'glowing', 'starry', 'fierce'] as const;
export type EyeStyle = (typeof EYE_STYLES)[number];

/** What a moderator saved for one horse slot. Every field optional: missing = the default. */
export interface HorseSetup {
  name?: string;
  coat?: string; // Colour id from COATS, or a custom "#RRGGBB"
  silk?: string; // Colour id from SILKS, or a custom "#RRGGBB"
  /** Ignored: stats are locked. Older saves may still have it. */
  build?: string;
  eyeColor?: string; // "#RRGGBB"
  eyeStyle?: EyeStyle;
  bootColor?: string; // "#RRGGBB"
}

export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
export const isEyeStyle = (v: unknown): v is EyeStyle => typeof v === 'string' && (EYE_STYLES as readonly string[]).includes(v);

export const NAME_MIN = 2;
export const NAME_MAX = 20;

/** Trimmed, single-spaced name, or an error for the moderator. */
export function cleanName(raw: string, takenByOthers: readonly string[]): { name: string } | { error: string } {
  const name = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (name.length < NAME_MIN || name.length > NAME_MAX) return { error: `Names are ${NAME_MIN}-${NAME_MAX} characters.` };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '.\-&!?]*$/u.test(name)) return { error: 'Use letters, numbers, spaces and simple punctuation only.' };
  if (/https?:|www\.|\/r\/|\bu\/|@/i.test(name)) return { error: 'No links, subreddits or usernames in horse names.' };
  if (isOffensive(name)) return { error: "That name isn't allowed. Pick one the whole community can cheer for." };
  if (takenByOthers.some((n) => n.toLowerCase() === name.toLowerCase())) return { error: `Another horse is already called ${name}.` };
  return { name };
}

const byId = <T extends { id: string }>(list: readonly T[], id: string | undefined, fallback: string): T =>
  list.find((x) => x.id === id) ?? list.find((x) => x.id === fallback)!;

/** Always the slot's own build: moderators change looks, never stats. */
export const buildOf = (horseId: number, _setup?: HorseSetup): Build => byId(BUILDS, undefined, DEFAULT_BUILD[horseId]);
/** A preset colour by id, or a custom "#RRGGBB" (the Mod Studio's picker and image extractor). */
const colourOf = (list: readonly Colour[], value: string | undefined, fallback: string): Colour =>
  isHex(value) ? { id: value.toUpperCase(), label: value.toUpperCase(), hex: value.toUpperCase() } : byId(list, value, fallback);
export const coatOf = (horseId: number, setup?: HorseSetup): Colour => colourOf(COATS, setup?.coat, DEFAULT_COAT[horseId]);
export const silkOf = (horseId: number, setup?: HorseSetup): Colour => colourOf(SILKS, setup?.silk, DEFAULT_SILK[horseId]);

/**
 * What to store for a slot: only what differs from the default (so a default horse stays default if we retune a
 * build later). Unknown ids, bad hex and bad eye styles are dropped. `name` must already be cleaned. Null = default.
 */
export function minimalSetup(horseId: number, draft: HorseSetup): HorseSetup | null {
  const base = ROSTER.find((h) => h.id === horseId)!;
  const colour = (list: readonly Colour[], v: string | undefined, def: string) => {
    if (!v) return undefined;
    const c = isHex(v) ? v.toUpperCase() : list.some((x) => x.id === v) ? v : undefined;
    // A custom hex equal to the default colour is the default.
    return c && c !== def && colourOf(list, c, def).hex !== colourOf(list, def, def).hex ? c : undefined;
  };
  const coat = colour(COATS, draft.coat, DEFAULT_COAT[horseId]);
  const silk = colour(SILKS, draft.silk, DEFAULT_SILK[horseId]);
  const setup: HorseSetup = {
    ...(draft.name && draft.name !== base.name ? { name: draft.name } : {}),
    ...(coat ? { coat } : {}),
    ...(silk ? { silk } : {}),
    ...(isHex(draft.eyeColor) ? { eyeColor: draft.eyeColor.toUpperCase() } : {}),
    ...(isEyeStyle(draft.eyeStyle) && draft.eyeStyle !== 'classic' ? { eyeStyle: draft.eyeStyle } : {}),
    ...(isHex(draft.bootColor) ? { bootColor: draft.bootColor.toUpperCase() } : {}),
  };
  return Object.keys(setup).length ? setup : null;
}

/** A roster horse as the moderator set it up (form is added by the caller). */
export function setUpHorse(base: RosterHorse, setup?: HorseSetup): Omit<Horse, 'form'> & { startForm: number[] } {
  const build = buildOf(base.id, setup);
  const { id: _id, label, about: _about, ...stats } = build;
  return {
    ...base,
    ...stats,
    // A bad name saved before the word filter existed falls back to the slot's own name.
    name: setup?.name && !isOffensive(setup.name) ? setup.name : base.name,
    coat: coatOf(base.id, setup).hex,
    silk: silkOf(base.id, setup).hex,
    type: label,
    // Looks only: they never change who the horse is, so its form history stays.
    ...(isHex(setup?.eyeColor) ? { eyeColor: setup.eyeColor.toUpperCase() } : {}),
    ...(isEyeStyle(setup?.eyeStyle) ? { eyeStyle: setup.eyeStyle } : {}),
    ...(isHex(setup?.bootColor) ? { bootColor: setup.bootColor.toUpperCase() } : {}),
    // A horse with a moderator's name is a new horse: no made-up backstory form.
    startForm: setup?.name && !isOffensive(setup.name) ? [] : base.startForm,
  };
}

/** The whole field as set up (index-aligned with ROSTER). */
export function setUpField(setups: Readonly<Record<number, HorseSetup | undefined>>) {
  return ROSTER.map((h) => setUpHorse(h, setups[h.id]));
}

/**
 * Each horse's win chance over every track, distance and crowd (no crowd actions), for the moderator to see
 * before a lopsided field goes live. ~1,400 quick races.
 */
export function fieldWinRates(horses: readonly Horse[], runsPerCondition = 60): number[] {
  const tracks = ['dry', 'muddy', 'snow', 'night'] as const;
  const dists = ['sprint', 'mile', 'marathon'] as const;
  const crowds = ['loud', 'quiet'] as const;
  const total = horses.map(() => 0);
  let k = 0;
  for (const track of tracks) for (const dist of dists) for (const crowd of crowds) {
    // Weighted like real days: track 40/25/15/20%.
    const w = { dry: 0.4, muddy: 0.25, snow: 0.15, night: 0.2 }[track] / 6;
    winChances(horses, { track, dist, crowd }, null, 4242 + 7919 * k++, runsPerCondition).forEach((p, i) => (total[i] += p * w));
  }
  return total;
}

const LOOK_KEYS = ['name', 'coat', 'silk', 'type', 'eyeColor', 'eyeStyle', 'bootColor', 'speed', 'stamina', 'mud', 'snow', 'night', 'nerves'] as const;

/**
 * Horses whose saved setup differs from how they race today: what the Mod Studio shows as "from tomorrow".
 * Colour hex compared case-insensitively; a field missing on an old card counts as different only if set now.
 */
export function pendingHorses(today: readonly Partial<Horse>[], setups: Readonly<Record<number, HorseSetup | undefined>>): PendingHorse[] {
  return setUpField(setups)
    .map(({ startForm: _s, ...next }) => next)
    .filter((next) => {
      const now = today.find((h) => h.id === next.id);
      if (!now) return false;
      if (now.guest) return true; // a guest runs in this lane today: Mod Studio shows the slot's own horse
      return LOOK_KEYS.some((k) => {
        const a = next[k];
        const b = now[k];
        if (a === undefined) return b !== undefined && k !== 'coat' && k !== 'type';
        if (b === undefined) return !(k === 'coat' || k === 'type'); // old cards had no coat/type: not a change
        return String(a).toLowerCase() !== String(b).toLowerCase();
      });
    });
}
