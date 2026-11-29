// src/tools/fixtures.ts — `npm run fixtures`: writes mock/fixtures/*.json for building and testing the replay UI.
// Each fixture is a REAL race from the shared engine (chosen by searching seeds for a scenario), plus the
// card, crowd and player tip the UI needs, and an `_expect` block saying what the UI should do.
// Re-run after any engine or replay change; commit the JSON so the UI side never needs the server.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { conditionsFromSeed, crowdShares, pointsFor, simulateRace, ENGINE_VERSION } from '../shared/engine.ts';
import { explainRace, explainTip } from '../shared/why.ts';
import { headlines, moods } from '../shared/paddock.ts';
import { callRace } from '../shared/commentary.ts';
import { replaySeconds } from '../shared/replay.ts';
import { ROSTER } from '../shared/roster.ts';
import type { CrowdView, Horse, RaceCard, RaceResult, Tip } from '../shared/types.ts';

const OUT = join(import.meta.dirname, '..', '..', 'mock', 'fixtures');
const DAY = 7;
const HORSES: Horse[] = ROSTER.map(({ startForm, ...h }) => ({ ...h, form: [...startForm] }));
const ids = HORSES.map((h) => h.id);
const NONE = [0, 0, 0, 0, 0, 0];

type Crowd = { carrots: number[]; bells: number[]; players: number; tips?: number[] };
type Found = { seed: number; result: RaceResult };
type Spec = {
  name: string;
  about: string;
  crowd: Crowd;
  /** Picks a race; gets the seed's result. */
  want: (r: RaceResult) => boolean;
  /** The fixture player's tip. */
  tip?: (r: RaceResult) => Tip | undefined;
  /** Strip every field added after engine 1.2.0 (the "old race" case). */
  old?: boolean;
  /** Stable Shop state for that day (claimed names / accessories). */
  stable?: Record<number, unknown>;
  notes: string[];
};

const place = (r: RaceResult, horseId: number) => r.order.indexOf(horseId) + 1;
const crowded: Crowd = { carrots: [0, 0, 0, 0, 12, 0], bells: [9, 0, 0, 0, 0, 0], players: 25, tips: [6, 5, 4, 3, 4, 3] };

const SPECS: Spec[] = [
  {
    name: 'photo',
    about: 'Winning margin under a short head: PHOTO freeze and 0.25x slow motion at the line.',
    crowd: { carrots: NONE, bells: NONE, players: 10, tips: [2, 2, 2, 2, 1, 1] },
    want: (r) => r.replay!.photo,
    tip: (r) => ({ horseId: r.order[0] }),
    notes: ['PHOTO banner about 1.2 s at finishTick, then the result.', 'Margin text from replay.margin.text.'],
  },
  {
    name: 'runaway',
    about: 'Winner clear by 5+ lengths: no PHOTO, shortest replay (about 25-30 s).',
    crowd: { carrots: NONE, bells: NONE, players: 10, tips: [2, 2, 2, 2, 1, 1] },
    want: (r) => r.replay!.margin.lengths >= 5,
    tip: (r) => ({ horseId: r.order[3] }),
    notes: ['No PHOTO.', 'Shortest replay of the set.'],
  },
  {
    name: 'carrot',
    about: 'A crowd carrot moment on the horse that wins: one big cut-in.',
    crowd: { carrots: [0, 0, 0, 0, 14, 0], bells: NONE, players: 20, tips: [4, 3, 3, 3, 4, 3] },
    want: (r) => r.replay!.moments.some((m) => m.kind === 'carrot' && m.horseId === r.order[0] && m.gained >= 1),
    tip: (r) => ({ horseId: r.order[0], action: { kind: 'carrot', horseId: r.order[0] } }),
    notes: ['Exactly the cut-ins in replay.moments (hold 0.4 s, zoom 1.5x, caption with count).', "Every other 🥕 event (effect 'boost'): small pop-up on that horse."],
  },
  {
    name: 'bell',
    about: 'A crowd bell moment on a horse that was leading: comic startle, never a fall.',
    crowd: { carrots: NONE, bells: [12, 0, 0, 0, 0, 0], players: 20, tips: [4, 3, 3, 3, 4, 3] },
    want: (r) =>
      r.replay!.moments.some((m) => m.kind === 'bell' && r.frames[m.t].indexOf(Math.max(...r.frames[m.t])) === ids.indexOf(m.horseId)),
    tip: (r) => ({ horseId: r.order[1], action: { kind: 'bell', horseId: ids[0] } }),
    notes: ['Bell cut-in: hop + "!" bubble, caption with count.', "Every other 🔔 event: small pop-up (effect 'hesitate' = flinch, 'stumble' = hop)."],
  },
  {
    name: 'latechange',
    about: 'The lead changes inside the last part of the stretch.',
    crowd: { carrots: NONE, bells: NONE, players: 10, tips: [2, 2, 2, 2, 1, 1] },
    want: (r) => {
      const s = r.replay!;
      return s.lastLeadChangeTick !== undefined && s.lastLeadChangeTick >= s.phases.wire - 5 && !s.photo;
    },
    tip: (r) => ({ horseId: r.order[0] }),
    notes: ['Running-order strip must animate the late swap.'],
  },
  {
    name: 'named',
    about: 'A horse renamed to a username with accessories (Stable Shop).',
    crowd: crowded,
    want: (r) => r.replay!.margin.lengths < 3,
    tip: (r) => ({ horseId: r.order[0] }),
    stable: { 2: { head: { id: 'top_hat', by: 'u/TurfWizard' }, neck: { id: 'red_scarf', by: 'u/TurfWizard' }, customName: { name: 'TurfWizard', by: 'u/TurfWizard' } } },
    notes: ['Horse #2 shows as "TurfWizard" in the strip, sprite and results, wearing a top hat and scarf.'],
  },
  {
    name: 'empty',
    about: 'Nobody played: no crowd moments, no YOUR TIP marker.',
    crowd: { carrots: NONE, bells: NONE, players: 0 },
    want: () => true,
    notes: ['No crowd cut-ins, no carrot/bell pop-ups, no YOUR TIP marker.'],
  },
  {
    name: 'old',
    about: 'A race stored before the replay script existed: must look exactly like today.',
    crowd: crowded,
    want: (r) => r.replay!.moments.length > 0,
    tip: (r) => ({ horseId: r.order[1] }),
    old: true,
    notes: ['No replay / phase / size / why fields at all. Fall back to the current replay.'],
  },
  {
    name: 'myplace2',
    about: "The player's horse finishes 2nd by a nose or short head.",
    crowd: { carrots: NONE, bells: NONE, players: 10, tips: [2, 2, 2, 2, 1, 1] },
    want: (r) => r.replay!.photo,
    tip: (r) => ({ horseId: r.order[1] }),
    notes: ['PHOTO shows (it is a race fact).', 'NO "so close" / "nearly" / "try again" text about the player\'s horse.'],
  },
];

function find(spec: Spec): Found {
  for (let k = 0; k < 20000; k++) {
    const seed = 900_000 + k * 7919;
    const result = simulateRace(HORSES, conditionsFromSeed(seed), spec.crowd, seed);
    if (spec.want(result)) return { seed, result };
  }
  throw new Error(`No seed found for fixture "${spec.name}"`);
}

function crowdView(c: Crowd): CrowdView {
  const tips = c.tips ?? NONE;
  const total = tips.reduce((a, b) => a + b, 0);
  return { players: c.players, share: tips.map((t) => (total ? Math.round((100 * t) / total) / 100 : 0)), carrots: c.carrots, bells: c.bells };
}

function stripNew(r: RaceResult): RaceResult {
  const { replay: _r, why: _w, whyMine: _m, ...rest } = r;
  return { ...rest, margin: rest.margin, events: rest.events.map(({ phase: _p, size: _s, ...e }) => e) };
}

/** A real 8-race history (so headlines have streaks and droughts to talk about). */
const HISTORY = HORSES.map(() => [] as number[]);
for (let k = 0; k < 8; k++) {
  const s = 777 + k;
  simulateRace(HORSES, conditionsFromSeed(s), { carrots: NONE, bells: NONE }, s).order.forEach((id, p) => HISTORY[ids.indexOf(id)].push(p + 1));
}

mkdirSync(OUT, { recursive: true });
const index: Record<string, string> = {};
for (const spec of SPECS) {
  const { seed, result } = find(spec);
  const conditions = conditionsFromSeed(seed);
  const tip = spec.tip?.(result);
  const card: RaceCard = {
    day: DAY,
    dateUtc: '2026-12-07',
    conditions,
    horses: HORSES.map((h, i) => (spec.old ? h : { ...h, mood: moods(HORSES, conditions, seed)[i] })),
    ...(spec.old ? {} : { headlines: headlines(HORSES, conditions, HISTORY, seed) }),
    status: 'finished',
    closesAt: Date.parse('2026-12-08T00:00:00Z'),
    watched: false,
    ...(tip ? { myTip: tip } : {}),
  };
  // The real race call, as the server makes it (claimed names from the fixture's Stable state).
  const named = HORSES.map((h) => {
    const claim = (spec.stable?.[h.id] as { customName?: { name: string } } | undefined)?.customName;
    return claim ? { ...h, name: claim.name } : h;
  });
  const call = callRace(result, {
    horses: named,
    conditions,
    shares: crowdShares(spec.crowd.tips ?? NONE),
    bells: spec.crowd.bells,
    players: spec.crowd.players,
    history: HORSES.map((h) => h.form),
  });
  const why = explainRace(result, { horses: named, conditions, effects: spec.crowd, seed });
  const shares = crowdShares(spec.crowd.tips ?? NONE);
  const myPoints = tip ? pointsFor(place(result, tip.horseId) - 1, shares[ids.indexOf(tip.horseId)] ?? 0) : 0;
  const myName = tip ? named.find((h) => h.id === tip.horseId)!.name : '';
  const full: RaceResult = {
    ...result,
    events: call.events,
    day: DAY,
    ...(why.length ? { why } : {}),
    ...(tip ? { myPlace: place(result, tip.horseId), myPoints, whyMine: explainTip(result, myName, tip.horseId, myPoints, ids, (id) => named.find((h) => h.id === id)?.name ?? `#${id}`) } : {}),
  };
  const out = spec.old ? stripNew(full) : full;
  const s = result.replay!;
  const fixture = {
    _about: spec.about,
    _expect: {
      winner: result.order[0],
      photo: s.photo,
      margin: s.margin.text,
      seconds: Math.round(replaySeconds(s.pace) * 10) / 10,
      moments: spec.old ? 0 : s.moments.length,
      myPlace: tip ? place(result, tip.horseId) : null,
      notes: spec.notes,
    },
    _engine: ENGINE_VERSION,
    card,
    crowd: crowdView(spec.crowd),
    result: out,
    ...(spec.stable ? { stable: { horses: spec.stable } } : {}),
  };
  writeFileSync(join(OUT, `${spec.name}.json`), JSON.stringify(fixture, null, 1) + '\n');
  index[spec.name] = spec.about;
  console.log(`${spec.name.padEnd(11)} seed ${seed}  ${s.photo ? 'PHOTO ' : '      '}${s.margin.text.padEnd(28)} ${fixture._expect.seconds} s  moments ${fixture._expect.moments}`);
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
