// Pure distance-post positions (3f, 2f, 1f to go) for the race track (U5).
// Matches engine RACE_LENGTH = 1000 units across sprint (6f), mile (8f), and marathon (16f).

import type { Distance } from '../../shared/types.js';

export const FURLONGS_BY_DISTANCE: Record<Distance, number> = {
  sprint: 6,
  mile: 8,
  marathon: 16,
};

export interface DistancePost {
  furlongsOut: number;
  label: string;
  /** Position in 0..1000 race units. */
  position: number;
}

export function distancePostsFor(dist: Distance): DistancePost[] {
  const furlongs = FURLONGS_BY_DISTANCE[dist] ?? 8;
  const perFurlong = 1000 / furlongs;
  return [3, 2, 1].map((k) => ({
    furlongsOut: k,
    label: `${k}f`,
    position: 1000 - k * perFurlong,
  }));
}
