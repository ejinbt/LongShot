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
  /** Reverse lookup: which race day a post belongs to (for menu actions on a post). */
  postDay: (postId: string) => `post:${postId}:day`,
  /** Highest race day that has a post. */
  latestDay: 'derby:latestDay',
  /** day -> timestamp: claim held while a request is running that day's race. */
  raceClaims: 'derby:raceClaims',
  /** userId -> points earned on that day's race. */
  dayPoints: (day: number) => `day:${day}:points`,
  /** Per-user totals: points, races, winners. */
  userStats: (userId: string) => `user:${userId}:stats`,
  /** Season leaderboard: sorted set userId -> points. */
  season: 'lb:season',
  /** userId -> latest known username (display only). */
  userNames: 'users:names',
  /** day -> timestamp: claim held while a request is creating that day's post (prevents duplicate posts). */
  postClaims: 'derby:postClaims',
} as const;

/** Per-day data (tips, counts, cards, results) expires after 30 days, per the Devvit data rules. */
export const DAY_DATA_TTL_SECONDS = 30 * 24 * 60 * 60;
