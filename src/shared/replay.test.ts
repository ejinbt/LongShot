import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateRace, conditionsFromSeed } from './engine.ts';
import { ROSTER } from './roster.ts';
import { marginWords, replaySeconds, REPLAY_SECONDS } from './replay.ts';
import type { Horse } from './types.ts';

const HORSES: Horse[] = ROSTER.map(({ startForm, ...h }) => ({ ...h, form: [...startForm] }));
const SEEDS = Array.from({ length: 400 }, (_, i) => 1000 + i * 7919);

function race(seed: number, crowd = { carrots: [0, 0, 0, 0, 0, 0], bells: [0, 0, 0, 0, 0, 0], players: 0 }) {
  return simulateRace(HORSES, conditionsFromSeed(seed), crowd, seed);
}

test('margin words follow the UK scale', () => {
  const cases: [number, string][] = [
    [0.03, 'a nose'], [0.1, 'a short head'], [0.2, 'a head'], [0.3, 'a neck'], [0.5, 'half a length'],
    [0.8, 'three-quarters of a length'], [1, 'a length'], [1.6, '1½ lengths'], [2.4, '2½ lengths'], [7, '7 lengths'],
    [14.4, '14 lengths'], [40, 'a distance'],
  ];
  for (const [l, text] of cases) assert.equal(marginWords(l).text, text, `${l} lengths`);
});

test('the replay script never contradicts the race', () => {
  for (const seed of SEEDS) {
    const r = race(seed);
    const s = r.replay!;
    const last = r.frames.length - 1;
    // Finish tick is where the stored winner actually crosses.
    const w = HORSES.findIndex((h) => h.id === r.order[0]);
    assert.ok(r.frames[s.finishTick][w] >= 1000, `seed ${seed}: winner not home at finishTick`);
    assert.ok(s.finishTick === 0 || r.frames[s.finishTick - 1][w] < 1000, `seed ${seed}: finishTick too late`);
    // Margin text is the one stored on the result.
    assert.equal(r.margin, `by ${s.margin.text}`);
    assert.equal(s.photo, s.margin.lengths < 0.15);
    // Phases in order, all before the finish.
    const p = s.phases;
    const seq = [p.gate, p.order, p.settle, p.move, p.stretch, p.wire];
    for (let i = 1; i < seq.length; i++) assert.ok(seq[i] >= seq[i - 1], `seed ${seed}: phases out of order`);
    assert.ok(p.wire <= s.finishTick);
    // Pace covers every frame exactly once, in order, with sane rates.
    assert.equal(s.pace[0].from, 0);
    assert.equal(s.pace.at(-1)!.to, last + 1);
    for (let i = 1; i < s.pace.length; i++) assert.equal(s.pace[i].from, s.pace[i - 1].to, `seed ${seed}: pace gap`);
    for (const seg of s.pace) assert.ok(seg.rate >= 0.15 && seg.rate <= 3 && seg.to > seg.from, `seed ${seed}: bad segment`);
  }
});

test('replays last about 30 s for a runaway and up to about 40 s for a close finish (short sprints a little less)', () => {
  for (const seed of SEEDS) {
    const r = race(seed);
    const secs = replaySeconds(r.replay!.pace);
    assert.ok(secs >= REPLAY_SECONDS.runaway - 6 && secs <= REPLAY_SECONDS.close + 3, `seed ${seed}: ${secs.toFixed(1)} s`);
  }
});

test('crowd cut-ins: at most 2, each a real crowd moment with the right count', () => {
  let seen = 0;
  for (const seed of SEEDS) {
    const crowd = { carrots: [0, 0, 0, 0, 12, 0], bells: [8, 0, 0, 0, 0, 0], players: 20 };
    const r = race(seed, crowd);
    const moments = r.replay!.moments;
    assert.ok(moments.length <= 2);
    for (const m of moments) {
      seen++;
      assert.ok(r.events.some((e) => e.kind === m.kind && e.horseId === m.horseId && e.t === m.t), `seed ${seed}: moment without event`);
      const i = HORSES.findIndex((h) => h.id === m.horseId);
      assert.equal(m.count, m.kind === 'carrot' ? crowd.carrots[i] : crowd.bells[i]);
    }
  }
  assert.ok(seen > 0, 'no crowd moments in 400 crowded races');
});

test('a race with no players has no crowd cut-ins', () => {
  for (const seed of SEEDS.slice(0, 50)) assert.equal(race(seed).replay!.moments.length, 0);
});

test('closeFinish: only when the margin is under half a length, on the first two home', () => {
  let close = 0;
  for (const seed of SEEDS) {
    const r = race(seed);
    const s = r.replay!;
    if (s.margin.lengths < 0.5) {
      close++;
      assert.ok(s.closeFinish, `seed ${seed}`);
      assert.deepEqual(s.closeFinish!.horseIds, [r.order[0], r.order[1]]);
      assert.equal(s.closeFinish!.to, s.finishTick);
      assert.ok(s.closeFinish!.from < s.closeFinish!.to);
    } else {
      assert.equal(s.closeFinish, undefined, `seed ${seed}`);
    }
    if (s.photo) assert.ok(s.closeFinish, 'every photo is a close finish');
  }
  assert.ok(close > 0);
});
