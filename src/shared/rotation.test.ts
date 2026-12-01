import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Horse } from './types.ts';
import { conditionsFromSeed, hashString, winChances } from './engine.ts';
import { ROSTER } from './roster.ts';
import { GUESTS, guestType } from './guests.ts';
import { GUESTS_PER_DAY, openness, pickField } from './rotation.ts';
import { headlines } from './paddock.ts';
import { pendingHorses, setUpField } from './builds.ts';
import { GUEST_HORSES } from '../client/sprites/guest-horses.ts';

const REGULARS: Horse[] = ROSTER.map(({ startForm, ...h }) => ({ ...h, form: startForm }));

test('guest list matches the pixel art (names, stats, colours)', () => {
  assert.equal(GUESTS.length, GUEST_HORSES.length);
  for (const art of GUEST_HORSES) {
    const g = GUESTS.find((x) => x.guest === art.id);
    assert.ok(g, `guest ${art.id} missing on the server`);
    for (const k of ['name', 'speed', 'stamina', 'mud', 'snow', 'night', 'nerves', 'coat', 'silk'] as const) {
      assert.equal(String(g[k]).toLowerCase(), String(art[k]).toLowerCase(), `${art.id}.${k}`);
    }
  }
  assert.equal(guestType(GUESTS.find((g) => g.guest === 'lucky-persimmon')!), 'Snow stayer');
});

test('pickField: same day => same field; two guests in two lanes, with their own identity', () => {
  const seed = hashString('day-7');
  const c = conditionsFromSeed(seed);
  const a = pickField({ regulars: REGULARS, conditions: c, seed });
  const b = pickField({ regulars: REGULARS, conditions: c, seed });
  assert.deepEqual(a, b);
  assert.equal(a.horses.length, 6);
  assert.deepEqual(a.horses.map((h) => h.id), [1, 2, 3, 4, 5, 6], 'lanes stay 1..6');
  assert.equal(a.guests.length, GUESTS_PER_DAY);
  for (const { lane, guest } of a.guests) {
    const h = a.horses[lane - 1];
    assert.equal(h.guest, guest);
    assert.equal(h.name, GUESTS.find((g) => g.guest === guest)!.name);
  }
  assert.equal(new Set(a.horses.map((h) => h.name)).size, 6, 'no duplicate names');
});

test('pickField respects Mod Studio horses, rests yesterday\'s bench and recent guests', () => {
  for (let d = 1; d <= 20; d++) {
    const seed = hashString(`rest-${d}`);
    const f = pickField({
      regulars: REGULARS,
      conditions: conditionsFromSeed(seed),
      seed,
      protectedLanes: [1, 2],
      benchedYesterday: [3],
      recentGuests: ['velvet-relay', 'mr-overtime'],
    });
    const lanes = f.guests.map((g) => g.lane);
    assert.ok(!lanes.includes(1) && !lanes.includes(2), 'customised horses run');
    assert.ok(!lanes.includes(3), 'benched yesterday => runs today');
    assert.ok(!f.guests.some((g) => g.guest === 'velvet-relay' || g.guest === 'mr-overtime'), 'recent guests rest');
  }
});

test('rotation makes races more open than the fixed six (average over 40 days)', () => {
  let fixed = 0;
  let rotated = 0;
  for (let d = 1; d <= 40; d++) {
    const seed = hashString(`open-${d}`);
    const c = conditionsFromSeed(seed);
    fixed += openness(winChances(REGULARS, c, null, seed, 150));
    rotated += openness(winChances(pickField({ regulars: REGULARS, conditions: c, seed }).horses, c, null, seed, 150));
  }
  assert.ok(rotated > fixed + 0.1 * 40, `rotated ${(rotated / 40).toFixed(2)} vs fixed ${(fixed / 40).toFixed(2)}`);
});

test('storylines skip races a horse sat out (0)', () => {
  const c = { track: 'dry', dist: 'mile', crowd: 'quiet' } as const;
  // Horse 1 won its last 3 RUNS, with a day off in between: still a streak.
  const history = REGULARS.map((_, i) => (i === 0 ? [1, 0, 1, 1] : [3, 2, 4, 5]));
  assert.ok(headlines(REGULARS, c, history, 1).some((t) => /Duke Thunder/.test(t) && /4/.test(t)), 'streak of 3 across the day off');
});

test('pendingHorses: a lane with a guest today shows the slot\'s own horse to the mod', () => {
  const field = setUpField({}).map(({ startForm: _s, ...h }) => ({ ...h, form: [] }));
  const today = field.map((h) => (h.id === 4 ? { ...h, name: 'Kite Runner', guest: 'kite-runner' } : h));
  const pending = pendingHorses(today, {});
  assert.deepEqual(pending.map((h) => h.id), [4]);
  assert.equal(pending[0].name, 'Lady Zoom');
});
