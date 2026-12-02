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
  /** Same for a guest horse (by guest id, never by the lane it ran in). Regulars get 0 on days they sat out. */
  guestForm: (guestId: string) => `guest:${guestId}:form`,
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
  /** Comment id (t1_…) of the app's stickied results comment on a day's post. Players' shares reply to it. */
  resultComment: (day: number) => `day:${day}:resultComment`,
  /** day -> timestamp: claim held while a request is posting that day's results comment. */
  commentClaims: 'derby:commentClaims',
  /** userId -> comment id of the result they shared that day (one share per player per race). */
  shares: (day: number) => `day:${day}:shares`,
  /** userId -> comment id ('pending' while posting): pre-race takes. One per player per race. */
  takes: (day: number) => `day:${day}:takes`,
  /** The app's pinned "Pre-race takes" comment that takes reply to. */
  takesComment: (day: number) => `day:${day}:takesComment`,
  /** userId -> timestamp: players who have watched (or skipped) that day's replay. Prevents result spoilers. */
  watched: (day: number) => `day:${day}:watched`,
  /** Anonymous usage counters for a race day (see core/stats.ts). */
  stats: (day: number) => `day:${day}:stats`,
  /** userId -> 1: who opened that day's race, only to count distinct visitors. Expires with the day. */
  visitors: (day: number) => `day:${day}:visitors`,
  /** Server errors on a UTC date ("YYYY-MM-DD"). */
  errors: (date: string) => `stats:errors:${date}`,
  /** Post id of the race post the app pinned to the top of the subreddit (unpinned when the next day opens). */
  pinnedPost: 'derby:pinnedPost',
  /** Set when a moderator deleted a day's race post: the daily job won't re-post it on its own. */
  postRemoved: (day: number) => `day:${day}:postRemoved`,
  /** Where the deleted-account sweep resumes in users:names (hScan cursor). */
  sweepCursor: 'derby:sweepCursor',
  /** TEST TOOL: active game tuning (JSON ActiveTuning). Absent = the engine's DEFAULT_TUNING. */
  tuning: 'derby:tuning',
  /** horseId -> HorseSetup JSON: the moderator's name, coat, rider colour and build. Used from the next race day. */
  horseSetup: 'derby:horseSetup',
  /** userId -> epoch ms: players who joined the subreddit with the game's Join button (hides the button). */
  joined: 'derby:joined',
  /** userId -> Devvit Journeys id: the player's journey for that race day (tip -> result). Expires with the day. */
  journeys: (day: number) => `day:${day}:journeys`,
  /** userId -> top-3 rate (players with SHARP_MIN_RACES+ races): the "sharpest tipsters" standings. */
  sharpest: 'derby:sharpest',
  /** userId -> username, for players who switched the "Top Tipster" flair on. Absent = off (the default). */
  flairOptIn: 'derby:flairOptIn',
  /** userId -> Hay balance. Separate from season points: spending Hay never changes the leaderboard. */
  hay: 'derby:hay',
  /** userId -> epoch ms: players who claimed the one-time 100 Hay starter chest. */
  starterChest: 'stable:starter_chest',
  /** userId -> "lastTippedDay:length": the player's daily tipping streak. */
  streak: 'derby:streak',
  /** userId -> race day of the player's last horse-name claim (3-day cooldown). */
  nameDay: 'derby:nameDay',
  /** "horseId:slot" -> JSON { id | name, by, userId }: that day's cosmetics, one per slot, first come first served. */
  stable: (day: number) => `day:${day}:stable`,
  /** userId -> horseId: the one horse each player styled that day. */
  stylers: (day: number) => `day:${day}:stylers`,
  /** userId -> horseId: who claimed a horse name that day (stops two claims at once). */
  namers: (day: number) => `day:${day}:namers`,
  /** userId -> Hay earned that day (tip + podium), so a test reset can take it back. */
  hayLog: (day: number) => `day:${day}:hayLog`,
  /** Time (ms) of the daily job's last run: proof the cron is firing (shown in usage stats). */
  lastTick: 'derby:lastTick',
  /** day -> JSON string[]: commentary line ids used that day (the call avoids repeating the last 3 days). */
  recentLines: 'derby:recentLines',
} as const;

/** Per-day data (tips, counts, cards, results) expires after 30 days, per the Devvit data rules. */
export const DAY_DATA_TTL_SECONDS = 30 * 24 * 60 * 60;
