// src/shared/stable.ts — Stable Shop rules shared by the server (which enforces them) and the client (which shows them).
// Hay is earned only by playing (no purchase, no real money) and is kept apart from season points:
// spending Hay can never change the leaderboard. Cosmetics never affect the race.

export type AccessorySlot = 'head' | 'neck' | 'hooves';

export type AccessoryId =
  // Headgear (6)
  | 'gold_crown'
  | 'cowboy_hat'
  | 'top_hat'
  | 'wizard_hat'
  | 'flower_crown'
  | 'halo'
  // Face & Neck (5)
  | 'pixel_shades'
  | 'monocle'
  | 'red_scarf'
  | 'royal_cape'
  | 'garland'
  // Legs & Hooves (4)
  | 'gold_shoes'
  | 'racing_boots'
  | 'leg_wraps'
  | 'flame_hooves';

export interface AccessoryDef {
  id: AccessoryId;
  name: string;
  slot: AccessorySlot;
  costHay: number;
  tagline: string;
}

export const ACCESSORIES: readonly AccessoryDef[] = [
  // Headgear (6)
  { id: 'flower_crown', name: 'Rose Crown', slot: 'head', costHay: 120, tagline: 'Woven blossoms & turf leaves' },
  { id: 'cowboy_hat', name: 'Cowboy Hat', slot: 'head', costHay: 140, tagline: 'Wide-brim saddle Stetson' },
  { id: 'top_hat', name: 'Derby Top Hat', slot: 'head', costHay: 160, tagline: 'Classic silk Ascot hat' },
  { id: 'wizard_hat', name: 'Star Wizard Hat', slot: 'head', costHay: 200, tagline: 'Midnight spire with gold stars' },
  { id: 'gold_crown', name: 'Gold Crown', slot: 'head', costHay: 220, tagline: 'Jeweled royal turf crown' },
  { id: 'halo', name: 'Golden Halo', slot: 'head', costHay: 240, tagline: 'Floating luminous ring' },

  // Face & Neck (5)
  { id: 'red_scarf', name: 'Crimson Scarf', slot: 'neck', costHay: 90, tagline: 'Fluttering striped knit scarf' },
  { id: 'pixel_shades', name: 'Turf Shades', slot: 'neck', costHay: 100, tagline: 'Cool retro track sunglasses' },
  { id: 'monocle', name: 'Brass Monocle', slot: 'neck', costHay: 110, tagline: 'Polished lens & gold chain' },
  { id: 'garland', name: "Winner's Roses", slot: 'neck', costHay: 180, tagline: 'Champion rose neck wreath' },
  { id: 'royal_cape', name: 'Velvet Cape', slot: 'neck', costHay: 250, tagline: 'Royal violet ermine cloak' },

  // Legs & Hooves (4)
  { id: 'leg_wraps', name: 'Turf Leg Wraps', slot: 'hooves', costHay: 80, tagline: 'Striped emerald & gold wraps' },
  { id: 'racing_boots', name: 'Racing Boots', slot: 'hooves', costHay: 110, tagline: 'Pro crimson track boots' },
  { id: 'gold_shoes', name: 'Gold Horseshoes', slot: 'hooves', costHay: 150, tagline: 'Gleaming 24k lucky hooves' },
  { id: 'flame_hooves', name: 'Flame Hooves', slot: 'hooves', costHay: 260, tagline: 'Blazing embers every stride' },
] as const;

export const ACCESSORY_BY_ID: Record<AccessoryId, AccessoryDef> = Object.fromEntries(
  ACCESSORIES.map((a) => [a.id, a])
) as Record<AccessoryId, AccessoryDef>;

/** Renaming a horse to your own username for one race day. */
export const NAME_CLAIM_COST_HAY = 500;
/** Off for the hackathon (Dec 3): players can't put their username on a horse, and names already bought are ignored.
 *  Flip to true to bring the Name tab back; the claim code is kept as is. */
export const NAME_CLAIMS_ENABLED = false;
/**
 * Race days between two name claims by the same player: 1 = one claim a day, no cooldown (decided 29 Nov:
 * 500 Hay already limits it). The claim is only on the horse you tipped.
 */
export const NAME_COOLDOWN_DAYS = 1;
/** Balance of a player who has never earned or spent Hay. */
export const STARTING_HAY = 50;
/** One-time welcome chest bonus claimable unconditionally after a race. */
export const STARTER_CHEST_HAY = 100;
/** Earned once per race day for locking in a tip. */
export const TIP_HAY = 20;

/**
 * Hay for a finishing place (0 = winner) given the points that tip earned.
 * A winner always earns more than 2nd place, and backing an unpopular winner earns more.
 */
export function podiumHay(place: number, points: number): number {
  if (place === 0) return Math.max(60, points);
  if (place === 1) return 50;
  if (place === 2) return 30;
  return 0;
}

/** Streak after tipping on `day`, given the previous streak (last tipped day and length). */
export function nextStreak(prev: { day: number; length: number } | null, day: number): { day: number; length: number } {
  if (!prev) return { day, length: 1 };
  if (prev.day === day) return prev; // already counted today
  if (prev.day === day - 1) return { day, length: prev.length + 1 };
  return { day, length: 1 };
}

/** Streak to show on `day`: still alive if the player tipped today or yesterday, otherwise 0. */
export function liveStreak(prev: { day: number; length: number } | null, day: number): number {
  return prev && (prev.day === day || prev.day === day - 1) ? prev.length : 0;
}
