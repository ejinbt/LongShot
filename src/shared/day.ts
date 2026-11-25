// src/shared/day.ts — One clock for the whole game: UTC. Tips close and races run at 00:00 UTC.
// Pure functions (no Date.now() inside) so they are easy to test and identical on every server.

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" (UTC) for an epoch-ms timestamp. */
export function utcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Epoch ms of 00:00 UTC on the given "YYYY-MM-DD". Throws on malformed input. */
export function startOfUtcDate(date: string): number {
  if (!DATE_RE.test(date)) throw new Error(`Invalid UTC date: ${date}`);
  const ms = Date.parse(`${date}T00:00:00.000Z`);
  if (Number.isNaN(ms) || utcDate(ms) !== date) throw new Error(`Invalid UTC date: ${date}`);
  return ms;
}

/** Tips for a race day close at the next 00:00 UTC, which is when that day's race runs. */
export function closesAt(date: string): number {
  return startOfUtcDate(date) + DAY_MS;
}

/** Race day number: the launch date is day 1. Dates before launch return 0. */
export function dayNumber(launchDate: string, date: string): number {
  const diff = Math.round((startOfUtcDate(date) - startOfUtcDate(launchDate)) / DAY_MS);
  return diff < 0 ? 0 : diff + 1;
}

/** Inverse of dayNumber: the UTC date of race day `day` (day >= 1). */
export function dateForDay(launchDate: string, day: number): string {
  if (!Number.isInteger(day) || day < 1) throw new Error(`Invalid race day: ${day}`);
  return utcDate(startOfUtcDate(launchDate) + (day - 1) * DAY_MS);
}
