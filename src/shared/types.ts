// src/shared/types.ts — Shared contract between UI and Backend
// Defined in daily-derby-plan.html Section 08

import type { Forecast } from './forecast.ts';

export type Track = "dry" | "muddy" | "snow" | "night";
export type Distance = "sprint" | "mile" | "marathon";
export type Crowd = "quiet" | "loud";
/** How a horse copes with a track condition. */
export type Fit = "loves" | "hates" | "neutral";

export interface Horse {
  id: number;
  name: string;
  speed: 1 | 2 | 3 | 4 | 5;
  stamina: 1 | 2 | 3 | 4 | 5;
  mud: Fit;
  snow: Fit;
  night: Fit;
  nerves: "calm" | "nervous";
  silk: string; // jockey (rider) colour, hex
  /** Coat colour, hex (moderator-chosen or the default). Older cards don't have it: use the pixel-art default. */
  coat?: string;
  /** Short build type for the card ("Sprinter", "Mud & snow stayer"). Older cards don't have it. */
  type?: string;
  /** Mod Studio looks (absent = the pixel-art default). Eye and boot colours are hex. */
  eyeColor?: string;
  eyeStyle?: 'classic' | 'glowing' | 'starry' | 'fierce';
  bootColor?: string;
  /** Set when a guest horse (src/shared/guests.ts) runs in this lane today: its permanent id. */
  guest?: string;
  form: number[]; // last finishing positions, newest last
  /** Paddock Report line for today (truthful flavour from track/distance fit). */
  mood?: string;
}

export interface RaceCard {
  day: number; // race day number, 1 = launch
  dateUtc: string; // "2026-12-01"
  conditions: {
    track: Track;
    dist: Distance;
    crowd: Crowd;
  };
  horses: Horse[];
  status: "open" | "closed" | "finished";
  closesAt: number; // epoch ms, 00:00 UTC
  myTip?: Tip;
  /** Finished races only: has this player already watched (or skipped) the replay? Show results only if true. */
  watched?: boolean;
  /** Forecast for the NEXT race day (most likely first). The crowd (loud/quiet) stays a surprise. */
  forecast?: Forecast;
  /** 0-2 storylines for today's race ("Bramble goes for 4 in a row"). */
  headlines?: string[];
  /** /api/today only: true when the viewer moderates this subreddit (shows the Mod Studio button). */
  isMod?: boolean;
  /**
   * /api/today, moderators only: horses whose saved setup differs from today's card, as they will race from the
   * next race day (name, colours, eyes, boots, build). Empty or absent = nothing waiting.
   */
  pendingHorses?: PendingHorse[];
  /** /api/today: true once this player joined the subreddit with the game's Join button (hide the button). */
  joined?: boolean;
  /** /api/today: true once this player posted their pre-race take for today (hide the button). */
  myTake?: boolean;
  /** /api/today: true once this player has played before (a finished race, or a tip today). Skip the
   * first-visit guide. Server-side, so it holds across devices and the Reddit app. */
  returning?: boolean;
}

/** A horse as a moderator's saved setup will make it (no form: a renamed horse starts fresh). */
export type PendingHorse = Omit<Horse, 'form' | 'mood'>;

export interface Tip {
  horseId: number;
  action?: {
    kind: "carrot" | "bell";
    horseId: number;
  };
}

export interface CrowdView {
  players: number;
  share: number[]; // per horse, 0..1
  carrots: number[];
  bells: number[];
}

export interface RaceEvent {
  t: number;
  text: string;
  highlight?: boolean;
  /** Set when the crowd caused this moment: show a 🔔 / 🥕 on that horse at tick `t`. */
  kind?: 'bell' | 'carrot';
  /**
   * What the crowd did to the horse (engine 1.3+, on every 🥕/🔔 event): 'boost' = carrots are keeping it faster,
   * 'hesitate' = a short slowdown from the bell, 'stumble' = a big stumble from the bell. Absent on older races (= stumble for bells).
   */
  effect?: 'boost' | 'hesitate' | 'stumble';
  /** The horse this line is about, on every stumble (bell or not) and every 🥕/🔔 moment. */
  horseId?: number;
  /** Which part of the race this line belongs to (styles the HUD and the line). */
  phase?: ReplayPhase;
  /** 'big' = stretch and wire calls, and the winner line. */
  size?: 'normal' | 'big';
}

export type ReplayPhase = 'gate' | 'order' | 'settle' | 'move' | 'stretch' | 'wire';
/** First tick of each phase. */
export type ReplayPhaseStarts = Record<ReplayPhase, number>;

export interface ReplayMargin {
  kind: 'nose' | 'short-head' | 'head' | 'neck' | 'half' | 'three-quarters' | 'length' | 'lengths' | 'distance';
  /** Winning margin in horse lengths, e.g. 0.05 or 2.5. */
  lengths: number;
  /** Ready to show: "a nose", "a short head", "2½ lengths". */
  text: string;
}

/** A crowd moment that gets the big cut-in (at most 2 per race). */
export interface ReplayMoment {
  t: number;
  horseId: number;
  kind: 'carrot' | 'bell';
  /** Players who fed / rang that horse. */
  count: number;
  /** Places that moment changed over the next ~40 ticks. */
  gained: number;
}

/** How to PRESENT the race. Never changes it. Built by src/shared/replay.ts. */
export interface ReplayScript {
  /** Index in frames where the winner crosses the line. */
  finishTick: number;
  phases: ReplayPhaseStarts;
  lastLeadChangeTick?: number;
  /** Winning margin under a short head's worth: freeze on the line with a PHOTO banner. */
  photo: boolean;
  margin: ReplayMargin;
  moments: ReplayMoment[];
  /** Playback speed: `rate` ticks per 33 ms step, for ticks [from, to). Covers 0..frames.length. */
  pace: { from: number; to: number; rate: number }[];
  /**
   * Set only when the finish is close (winning margin under half a length, about 1 race in 7):
   * the ONLY place for real slow motion and the zoom on the legs of the two horses at the line.
   * Ticks [from, to] = the last few strides up to the winner crossing (to = finishTick).
   */
  closeFinish?: { from: number; to: number; horseIds: [number, number] };
}

/** What the crowd's carrots and bells actually did to one horse (only horses that got any). */
export interface CrowdImpact {
  horseId: number;
  /** Ground the carrots saved, in lengths (0 if none or the race was too short for them to matter). */
  carrotLengths: number;
  /** Stumbles caused by the bell (on top of the horse's normal stumbles). */
  bellStumbles: number;
  /** Short hesitations caused by the bell (engine 1.3+). */
  bellHesitations?: number;
}

export interface RaceResult {
  day: number;
  engineVersion: string;
  seed: number;
  order: number[]; // horse ids, winner first
  margin: string; // "by a neck"
  events: RaceEvent[];
  frames: number[][]; // per tick, position per horse (~280 × 6)
  tuning?: string; // which game-feel preset the race ran with (testing only)
  crowdImpact?: CrowdImpact[];
  /** Presentation script for the replay (absent on races run before it existed). */
  replay?: ReplayScript;
  /** 2-3 plain lines: why the race went the way it did. */
  why?: string[];
  /** One plain line about the caller's own tip (only in /api/result for that player). */
  whyMine?: string;
  myPoints?: number;
  myPlace?: number;
}

export interface Leaderboard {
  season: {
    user: string;
    points: number;
    winners: number;
  }[];
  me?: {
    /** Your Reddit username (no "u/"), also when you're outside the top `season` rows. */
    user?: string;
    rank: number;
    points: number;
    /** Races tipped this season, top-3 finishes of your tip, top-3 rate (whole %), points per race. */
    races?: number;
    top3?: number;
    hitRate?: number;
    perRace?: number;
    /** Your place in `sharpest` (absent until you have SHARP_MIN_RACES races). */
    sharpRank?: number;
  };
  /**
   * "Sharpest tipsters": top 10 by top-3 rate (how often their tip finished top 3; ties: points per race),
   * players with at least `sharpMinRaces` races. Rewards steady reading of the race; `season` rewards totals.
   */
  sharpest?: { user: string; hitRate: number; top3: number; races: number; perRace: number }[];
  sharpMinRaces?: number;
  horses: {
    horseId: number;
    /** The regular's own name (on guest days today's card has a guest in this lane: don't use the card's name). */
    name?: string;
    wins: number;
    top3: number;
    /** Races this horse has run (its recorded form). */
    races: number;
    /** Guest horses only: the guest id and silk colour (horseId is then 0: guests have no fixed number). */
    guest?: string;
    silk?: string;
  }[];
}
