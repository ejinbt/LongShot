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
  silk: string; // jockey colour, hex
  form: number[]; // last finishing positions, newest last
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
}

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
  /** The horse this line is about, on every stumble (bell or not) and every 🥕/🔔 moment. */
  horseId?: number;
}

/** What the crowd's carrots and bells actually did to one horse (only horses that got any). */
export interface CrowdImpact {
  horseId: number;
  /** Ground the carrots saved, in lengths (0 if none or the race was too short for them to matter). */
  carrotLengths: number;
  /** Stumbles caused by the bell (on top of the horse's normal stumbles). */
  bellStumbles: number;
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
    rank: number;
    points: number;
  };
  horses: {
    horseId: number;
    wins: number;
    top3: number;
  }[];
}
