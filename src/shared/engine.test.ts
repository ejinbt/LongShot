import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Horse } from './types.ts';
import {
  conditionsFromSeed,
  crowdShares,
  hashString,
  pointsFor,
  RACE_LENGTH,
  simulateRace,
  winChances,
  type Conditions,
  type Effects,
} from './engine.ts';
import { ROSTER } from './roster.ts';

const HORSES: Horse[] = ROSTER.map(({ startForm, ...h }) => ({ ...h, form: startForm }));
const NO_EFFECTS: Effects = { carrots: [0, 0, 0, 0, 0, 0], bells: [0, 0, 0, 0, 0, 0] };
const ALL_CONDITIONS: Conditions[] = (['dry', 'muddy', 'snow', 'night'] as const).flatMap((track) =>
  (['sprint', 'mile', 'marathon'] as const).flatMap((dist) =>
    (['quiet', 'loud'] as const).map((crowd) => ({ track, dist, crowd }))
  )
);

test('same inputs + same seed => identical race', () => {
  const c: Conditions = { track: 'muddy', dist: 'mile', crowd: 'loud' };
  const a = simulateRace(HORSES, c, NO_EFFECTS, 12345);
  const b = simulateRace(HORSES, c, NO_EFFECTS, 12345);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.frames, simulateRace(HORSES, c, NO_EFFECTS, 54321).frames, 'a different seed gives a different race');
});

test('every race is well-formed across many seeds and all conditions', () => {
  for (const c of ALL_CONDITIONS) {
    for (let seed = 1; seed <= 50; seed++) {
      const r = simulateRace(HORSES, c, NO_EFFECTS, hashString(`wellformed:${seed}`));
      assert.deepEqual([...r.order].sort(), HORSES.map((h) => h.id).sort(), 'order is a permutation of horse ids');
      assert.deepEqual(r.frames[0], [0, 0, 0, 0, 0, 0], 'starts at the gate');
      assert.ok(r.frames.at(-1)!.every((p) => p === RACE_LENGTH), 'everyone finishes');
      assert.ok(r.frames.length > 150 && r.frames.length < 600, `sane race length (${r.frames.length} frames)`);
      for (let t = 1; t < r.frames.length; t++) {
        r.frames[t].forEach((p, i) => assert.ok(p >= r.frames[t - 1][i], 'horses never move backwards'));
      }
      for (const e of r.events) assert.ok(e.t >= 0 && e.t < r.frames.length, 'events point at real frames');
      assert.match(r.margin, /^by /);
      assert.match(r.events.at(-1)!.text, / wins by /);
    }
  }
});

test('finish order follows who crossed the line first, not array position', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const r = simulateRace(HORSES, { track: 'dry', dist: 'sprint', crowd: 'quiet' }, NO_EFFECTS, seed);
    const firstToFinish = (id: number) => {
      const i = HORSES.findIndex((h) => h.id === id);
      return r.frames.findIndex((f) => f[i] === RACE_LENGTH);
    };
    for (let k = 1; k < r.order.length; k++) {
      assert.ok(firstToFinish(r.order[k - 1]) <= firstToFinish(r.order[k]), `seed ${seed}: order matches finish frames`);
    }
  }
});

test('balance: no horse dominates, every horse has conditions where it can win', () => {
  const perCondition = ALL_CONDITIONS.map((c, k) => winChances(HORSES, c, null, 1000 + k * 7919, 400));
  const average = HORSES.map((_, i) => perCondition.reduce((s, w) => s + w[i], 0) / perCondition.length);

  average.forEach((p, i) => {
    assert.ok(p >= 0.08 && p <= 0.3, `${HORSES[i].name} wins ${(p * 100).toFixed(1)}% overall (want 8–30%)`);
  });
  perCondition.forEach((w, k) => {
    // 70%: when the going, distance and crowd all line up for one horse (and its rivals are jumpy), it should be a strong favourite.
    assert.ok(Math.max(...w) <= 0.7, `favourite too strong in ${JSON.stringify(ALL_CONDITIONS[k])}: ${w}`);
  });
  HORSES.forEach((h, i) => {
    const best = Math.max(...perCondition.map((w) => w[i]));
    assert.ok(best >= 0.2, `${h.name} never has a real chance (best ${(best * 100).toFixed(1)}%)`);
  });
});

test('carrots help and bells hurt (statistically)', () => {
  const c: Conditions = { track: 'dry', dist: 'marathon', crowd: 'loud' };
  const target = 5; // Comet Kid: a real contender over a dry marathon, and nervous
  const carrots: Effects = { carrots: [0, 0, 0, 0, 0, 25], bells: [0, 0, 0, 0, 0, 0] };
  const bells: Effects = { carrots: [0, 0, 0, 0, 0, 0], bells: [0, 0, 0, 0, 0, 25] };
  const base = winChances(HORSES, c, null, 777, 400)[target];
  assert.ok(winChances(HORSES, c, carrots, 777, 400)[target] > base, 'carrots raise win chance');
  assert.ok(winChances(HORSES, c, bells, 777, 400)[target] < base, 'bells lower win chance');
});

test('conditions come only from the seed and cover every option', () => {
  assert.deepEqual(conditionsFromSeed(42), conditionsFromSeed(42));
  const seen = new Set<string>();
  let muddy = 0;
  for (let s = 0; s < 2000; s++) {
    const c = conditionsFromSeed(s);
    seen.add(`${c.track}/${c.dist}/${c.crowd}`);
    if (c.track === 'muddy') muddy++;
  }
  assert.equal(seen.size, 24, 'all 24 combinations occur');
  assert.ok(muddy / 2000 > 0.2 && muddy / 2000 < 0.3, 'about 25% muddy');
});

test('big posts: thousands of carrots on every horse do not max out the field', () => {
  const c: Conditions = { track: 'dry', dist: 'marathon', crowd: 'quiet' };
  const even: Effects = { carrots: [1700, 1700, 1700, 1700, 1700, 1700], bells: [0, 0, 0, 0, 0, 0], players: 10200 };
  const base = winChances(HORSES, c, null, 99, 400);
  const withCarrots = winChances(HORSES, c, even, 99, 400);
  // An even spread is ~1/6 share each: a small, equal boost, so the field keeps its shape.
  base.forEach((p, i) => assert.ok(Math.abs(withCarrots[i] - p) < 0.12, `${HORSES[i].name}: ${p} -> ${withCarrots[i]}`));
});

test('big posts: thousands of bells cannot break a horse', () => {
  const c: Conditions = { track: 'dry', dist: 'mile', crowd: 'quiet' };
  const pile: Effects = { carrots: [0, 0, 0, 0, 0, 0], bells: [5000, 0, 0, 0, 0, 0], players: 10000 };
  for (let seed = 1; seed <= 100; seed++) {
    const r = simulateRace(HORSES, c, pile, seed);
    const stumbles = r.events.filter((e) => e.text.startsWith(HORSES[0].name) && /stumbles/.test(e.text)).length;
    assert.ok(stumbles <= 5, `seed ${seed}: ${stumbles} stumbles`);
    assert.ok(r.frames.length < 600, 'race still finishes normally');
  }
  // Half the players belling Duke Thunder hurts Duke Thunder, but Duke Thunder can still win.
  assert.ok(winChances(HORSES, c, pile, 5, 400)[0] > 0.05, 'still a contender');
});

test('a single player in a quiet subreddit barely moves the race', () => {
  const c: Conditions = { track: 'dry', dist: 'marathon', crowd: 'loud' };
  const one: Effects = { carrots: [0, 0, 0, 0, 0, 1], bells: [0, 0, 0, 0, 0, 0], players: 1 };
  const base = winChances(HORSES, c, null, 321, 400)[5];
  assert.ok(Math.abs(winChances(HORSES, c, one, 321, 400)[5] - base) < 0.06);
});

test('snow and night use each horse’s fit', () => {
  // Duke Thunder hates snow but loves night; snow also blunts raw speed, which helps slow King Midnight.
  const snow = winChances(HORSES, { track: 'snow', dist: 'mile', crowd: 'quiet' }, null, 11, 400);
  const dry = winChances(HORSES, { track: 'dry', dist: 'mile', crowd: 'quiet' }, null, 11, 400);
  const night = winChances(HORSES, { track: 'night', dist: 'mile', crowd: 'quiet' }, null, 11, 400);
  assert.ok(snow[0] < dry[0], 'Duke Thunder is worse on snow');
  assert.ok(night[0] > dry[0], 'Duke Thunder is better at night');
  assert.ok(snow[4] > dry[4], 'King Midnight (slow, max stamina) does better on snow than on dry');
  assert.ok(snow[2] > dry[2], 'Sir Biscuit loves snow');
});

test('points: underdog winners pay more, never negative', () => {
  assert.equal(pointsFor(0, 0.18), 96);
  assert.equal(pointsFor(0, 0.6), 62);
  assert.equal(pointsFor(0, 1), 30);
  assert.ok(pointsFor(0, 1) > pointsFor(1, 0), 'a winner always beats 2nd place');
  assert.equal(pointsFor(1, 0.5), 20);
  assert.equal(pointsFor(2, 0.5), 10);
  assert.equal(pointsFor(5, 0.5), 0);
  assert.equal(pointsFor(0, 7), 30, 'share is clamped');
});

test('crowd shares', () => {
  assert.deepEqual(crowdShares([1, 1, 2, 0, 0, 0]), [0.25, 0.25, 0.5, 0, 0, 0]);
  assert.deepEqual(crowdShares([0, 0, 0, 0, 0, 0]), [0, 0, 0, 0, 0, 0]);
});

test('crowd moments: no carrots or bells means no 🥕/🔔 calls and no impact', () => {
  for (const c of ALL_CONDITIONS) {
    const r = simulateRace(HORSES, c, NO_EFFECTS, hashString(`quiet-crowd:${c.track}${c.dist}${c.crowd}`));
    assert.equal(r.events.filter((e) => e.kind).length, 0);
    assert.deepEqual(r.crowdImpact, []);
  }
});

test('crowd moments: bell and carrot calls name only the horse the crowd targeted', () => {
  const c: Conditions = { track: 'dry', dist: 'marathon', crowd: 'loud' };
  // 80 players: 40 carrot Bella Rose (#2), 40 bell Duke Thunder (#1).
  const effects: Effects = { carrots: [0, 40, 0, 0, 0, 0], bells: [40, 0, 0, 0, 0, 0], players: 80 };
  let bellCalls = 0;
  let carrotCalls = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const r = simulateRace(HORSES, c, effects, hashString(`moments:${seed}`));
    for (const e of r.events) {
      if (e.kind === 'bell') { bellCalls++; assert.equal(e.horseId, 1); }
      if (e.kind === 'carrot') { carrotCalls++; assert.equal(e.horseId, 2); }
    }
    const duke = r.crowdImpact!.find((x) => x.horseId === 1)!;
    const bella = r.crowdImpact!.find((x) => x.horseId === 2)!;
    assert.equal(r.crowdImpact!.length, 2, 'impact lists only targeted horses');
    assert.ok(duke.bellStumbles + (duke.bellHesitations ?? 0) >= r.events.filter((e) => e.kind === 'bell').length, 'impact counts every bell moment (some come after the winner crosses)');
    assert.ok(r.events.filter((e) => e.kind === 'carrot' && e.horseId === 2).length <= 3, 'at most 3 carrot pops per horse');
    assert.ok(bella.carrotLengths > 0, 'carrots save ground in a marathon');
  }
  assert.ok(bellCalls > 0, 'bells cause some stumbles');
  assert.ok(carrotCalls > 0, 'carrots produce second-wind calls');
});
