// src/shared/rotation.ts — Which six horses run today. Every day GUESTS_PER_DAY guest horses (guests.ts) take
// the lanes of regulars who sit the day out. We choose (not the players) by trying many line-ups against today's
// track, distance and crowd and keeping the most open race: the one whose win chances are spread widest, so
// more horses can really win and the favourite isn't a sure thing. Reading the conditions still matters: the
// field is open, not random.
// Pure and seeded: the same day always gives the same field. The server freezes the result in the card.

import type { Horse } from './types.ts';
import { hashString, mulberry32, winChances, type Conditions } from './engine.ts';
import { GUESTS, guestType, type GuestHorse } from './guests.ts';

export const GUESTS_PER_DAY = 2;
/** Line-ups tried per day, and simulated races per line-up (≈ 1 s of engine time in total). */
export const ROTATION_CANDIDATES = 36;
export const ROTATION_RUNS = 120;
/** A guest who ran in the last RECENT_DAYS days is rested, so the guests take turns. */
export const RECENT_DAYS = 2;

export type FieldInput = {
  /** The six regular horses, in lane order (lane = id), with their shown form. */
  regulars: readonly Horse[];
  conditions: Conditions;
  seed: number;
  /** Lanes the moderator customised in Mod Studio: benched only when there's no other choice. */
  protectedLanes?: readonly number[];
  /** Guest ids that ran recently (rested today when enough others are left). */
  recentGuests?: readonly string[];
  /** Lanes whose regular sat out yesterday: they run today, so no regular misses two days in a row. */
  benchedYesterday?: readonly number[];
  /** Shown form of each guest (newest last), by guest id. */
  guestForm?: Readonly<Record<string, number[]>>;
};

export type Field = { horses: Horse[]; guests: { lane: number; guest: string }[]; spread: number };

/** Spread of the win chances: entropy, 0 (one sure winner) .. ln(6) (all equal). */
export function openness(chances: readonly number[]): number {
  return -chances.reduce((sum, p) => (p > 0 ? sum + p * Math.log(p) : sum), 0);
}

/** A guest dressed as today's runner in `lane`. */
export function guestRunner(g: GuestHorse, lane: number, form: number[] = []): Horse {
  return {
    id: lane,
    name: g.name,
    speed: g.speed,
    stamina: g.stamina,
    mud: g.mud,
    snow: g.snow,
    night: g.night,
    nerves: g.nerves,
    silk: g.silk,
    coat: g.coat,
    type: guestType(g),
    guest: g.guest,
    form,
  };
}

export function pickField(input: FieldInput): Field {
  const { regulars, conditions, seed } = input;
  const rand = mulberry32(hashString(`field:${seed}`));
  const lanes = regulars.map((h) => h.id);
  const unprotected = lanes.filter((l) => !input.protectedLanes?.includes(l));
  const rested = unprotected.filter((l) => !input.benchedYesterday?.includes(l));
  const free = rested.length >= GUESTS_PER_DAY ? rested : unprotected;
  const benchable = free.length >= GUESTS_PER_DAY ? free : lanes;
  const freshGuests = GUESTS.filter((g) => !input.recentGuests?.includes(g.guest));
  const pool = freshGuests.length >= GUESTS_PER_DAY * 2 ? freshGuests : [...GUESTS];

  const pickSome = <T>(items: readonly T[], n: number): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  };

  let best: Field | null = null;
  const tried = new Set<string>();
  for (let k = 0; k < ROTATION_CANDIDATES; k++) {
    const bench = pickSome(benchable, GUESTS_PER_DAY).sort((a, b) => a - b);
    const guests = pickSome(pool, GUESTS_PER_DAY);
    const key = `${bench.join(',')}|${guests.map((g) => g.guest).sort().join(',')}`;
    if (tried.has(key)) continue;
    tried.add(key);
    const horses = regulars.map((h) => {
      const at = bench.indexOf(h.id);
      return at < 0 ? h : guestRunner(guests[at], h.id, input.guestForm?.[guests[at].guest] ?? []);
    });
    // Same race seeds for every line-up, so they're compared on equal terms.
    const spread = openness(winChances(horses, conditions, null, hashString(`field-runs:${seed}`), ROTATION_RUNS));
    if (!best || spread > best.spread) {
      best = { horses, guests: bench.map((lane, i) => ({ lane, guest: guests[i].guest })), spread };
    }
  }
  return best!;
}
