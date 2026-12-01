import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conditionsFromSeed, simulateRace, type Effects } from './engine.ts';
import { explainRace, explainTip } from './why.ts';
import { ROSTER } from './roster.ts';
import type { Horse } from './types.ts';

const HORSES: Horse[] = ROSTER.map(({ startForm, ...h }) => ({ ...h, form: [...startForm] }));
const SEEDS = Array.from({ length: 300 }, (_, i) => 5000 + i * 7919);
const CROWD: Effects = { carrots: [0, 0, 1, 3, 0, 2], bells: [3, 0, 0, 0, 0, 4], players: 21 };
const NONE: Effects = { carrots: [0, 0, 0, 0, 0, 0], bells: [0, 0, 0, 0, 0, 0], players: 21 };
const ctx = (seed: number, effects: Effects) => ({ horses: HORSES, conditions: conditionsFromSeed(seed), effects, seed });

test('why: 2 lines without a crowd, 3 with one, the same every time', () => {
  for (const seed of SEEDS) {
    const plain = explainRace(simulateRace(HORSES, conditionsFromSeed(seed), NONE, seed), ctx(seed, NONE));
    assert.equal(plain.length, 2, `seed ${seed}`);
    const r = simulateRace(HORSES, conditionsFromSeed(seed), CROWD, seed);
    const lines = explainRace(r, ctx(seed, CROWD));
    assert.equal(lines.length, 3, `seed ${seed}`);
    assert.deepEqual(lines, explainRace(r, ctx(seed, CROWD)));
    for (const l of lines) assert.ok(l.length > 0 && !l.includes('undefined') && !l.includes('#'), `seed ${seed}: "${l}"`);
  }
});

test('why: the crowd line is true (checked against the race without carrots and bells)', () => {
  let changed = 0;
  for (const seed of SEEDS) {
    const r = simulateRace(HORSES, conditionsFromSeed(seed), CROWD, seed);
    const without = simulateRace(HORSES, conditionsFromSeed(seed), NONE, seed);
    const line = explainRace(r, ctx(seed, CROWD))[2];
    const winnerName = HORSES.find((h) => h.id === r.order[0])!.name;
    if (without.order[0] !== r.order[0]) {
      changed++;
      const was = HORSES.find((h) => h.id === without.order[0])!.name;
      assert.ok(line.includes(winnerName) || line.includes(was), `seed ${seed}: "${line}"`);
      assert.ok(!line.includes("didn't change"), `seed ${seed}: winner changed but "${line}"`);
    } else {
      assert.ok(!/won it|wins\.$|changed the winner/.test(line), `seed ${seed}: winner did not change but "${line}"`);
    }
    if (line.includes("didn't change the finish")) assert.deepEqual(r.order, without.order, `seed ${seed}`);
  }
  assert.ok(changed > 0, 'some crowds change the winner');
});

test('why: "led all the way" means the winner led from the early part to the line', () => {
  for (const seed of SEEDS) {
    const r = simulateRace(HORSES, conditionsFromSeed(seed), NONE, seed);
    const shape = explainRace(r, ctx(seed, NONE))[1];
    if (!shape.endsWith('led all the way.')) continue;
    const wi = HORSES.findIndex((h) => h.id === r.order[0]);
    for (let t = r.replay!.phases.order; t <= r.replay!.finishTick; t++) {
      assert.equal(r.frames[t][wi], Math.max(...r.frames[t]), `seed ${seed} tick ${t}`); // level at the line counts as leading
    }
  }
});

test('whyMine: true margins and runs, never a near-miss nudge', () => {
  const ids = HORSES.map((h) => h.id);
  const nameOf = (id: number) => HORSES.find((h) => h.id === id)!.name;
  let gaps = 0;
  let runs = 0;
  for (const seed of SEEDS.slice(0, 60)) {
    const r = simulateRace(HORSES, conditionsFromSeed(seed), CROWD, seed);
    for (const h of HORSES) {
      for (const line of [explainTip(r, h.name, h.id, 20), explainTip(r, h.name, h.id, 20, ids, nameOf)]) {
        assert.ok(line.startsWith(`Your tip, ${h.name}:`));
        assert.ok(!/close|nearly|almost|unlucky|try again|next time|so near/i.test(line), line);
      }
      const line = explainTip(r, h.name, h.id, 20, ids, nameOf);
      const place = r.order.indexOf(h.id);
      const gap = line.match(/, (.+) behind (.+?)[,.]/);
      if (gap) {
        gaps++;
        // The named horse really finished just ahead.
        assert.equal(gap[2], nameOf(r.order[place - 1]), line);
      }
      const run = line.match(/ was (leading|\d)(?:st|nd|rd|th)? at the final stretch/);
      if (run) {
        runs++;
        assert.ok(line.includes(`${h.name} was`), `names the horse, not "it": ${line}`);
        // A stated run is a real move of 2+ places.
        const was = run[1] === 'leading' ? 1 : Number(run[1]);
        assert.ok(Math.abs(was - (place + 1)) >= 2, line);
      }
    }
  }
  assert.ok(gaps > 20 && runs > 5, `near-miss lines should show up: gaps ${gaps}, runs ${runs}`);
});
