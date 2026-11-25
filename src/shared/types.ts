// src/shared/types.ts — Shared contract between UI and Backend
// Defined in daily-derby-plan.html Section 08

export type Track = "dry" | "muddy";
export type Distance = "sprint" | "mile" | "marathon";
export type Crowd = "quiet" | "loud";

export interface Horse {
  id: number;
  name: string;
  speed: 1 | 2 | 3 | 4 | 5;
  stamina: 1 | 2 | 3 | 4 | 5;
  mud: "loves" | "hates" | "neutral";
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
}

export interface RaceResult {
  day: number;
  engineVersion: string;
  seed: number;
  order: number[]; // horse ids, winner first
  margin: string; // "by a neck"
  events: RaceEvent[];
  frames: number[][]; // per tick, position per horse (~280 × 6)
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
