// src/server/core/keys.ts — Every Redis key in one place (Devvit Redis can't list keys, so never build keys ad hoc).

export const keys = {
  /** UTC date ("YYYY-MM-DD") of race day 1 in this subreddit. Set once. */
  launchDate: 'derby:launchDate',
  /** Frozen race card for a day (JSON, includes the private seed). */
  card: (day: number) => `day:${day}:card`,
  /** userId (t2_…) -> stored tip JSON. One field per user per day. */
  tips: (day: number) => `day:${day}:tips`,
  /** horseId -> number of tips (live display; the daily job recounts from `tips`). */
  counts: (day: number) => `day:${day}:counts`,
  carrots: (day: number) => `day:${day}:carrots`,
  bells: (day: number) => `day:${day}:bells`,
  /** Stored RaceResult JSON once the race has run. */
  result: (day: number) => `day:${day}:result`,
  /** Real finishing positions for a horse (JSON number[]), oldest first. */
  form: (horseId: number) => `horse:${horseId}:form`,
  /** Reddit post id (t3_…) of a day's race post. */
  postId: (day: number) => `day:${day}:postId`,
  /** day -> timestamp: claim held while a request is creating that day's post (prevents duplicate posts). */
  postClaims: 'derby:postClaims',
} as const;

/** Per-day data (tips, counts, cards, results) expires after 30 days, per the Devvit data rules. */
export const DAY_DATA_TTL_SECONDS = 30 * 24 * 60 * 60;
