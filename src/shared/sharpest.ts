// src/shared/sharpest.ts — "Sharpest tipsters": standings by TOP-3 RATE (how often your tip finishes top 3),
// so steady, skilled players get credit without needing one lucky upset. Season sim (docs/gameplay.md
// point 8): ranked by total points, #1 goes to whoever hit a big upset; ranked by top-3 rate, the players who
// read the going best come out on top most often. Points per race breaks ties. Pure: server and tests.

/** Races a player needs before they appear in the sharpest standings. */
export const SHARP_MIN_RACES = 7;

/** Points per race, rounded to one decimal for display. */
export const perRace = (points: number, races: number): number => (races > 0 ? Math.round((points / races) * 10) / 10 : 0);

/** Share of races where your tip finished top 3, as a whole percent. */
export const hitRate = (top3: number, races: number): number => (races > 0 ? Math.round((100 * top3) / races) : 0);

/**
 * Sorted-set score: top-3 rate, then points per race, then more races. Each tie-break is scaled below the
 * smallest step of the one before it (top-3 rate moves in steps of at least 1/races; points per race
 * is at most 110, so 110 x 1e-5 stays under that for any season under ~90 races).
 */
export const sharpScore = (top3: number, points: number, races: number): number =>
  races > 0 ? top3 / races + (points / races) * 1e-5 + Math.min(races, 9999) * 1e-9 : 0;
