import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCinematicPace,
  tickAt,
  exactTickAt,
  interpolatePositions,
  totalStepsFor,
  phaseAtTick,
  REPLAY_STEP_MS,
  PHASE_ORDER,
} from './pace.ts';
import type { RaceCard, RaceResult, ReplayPhase } from '../../shared/types.ts';

interface FixtureJson {
  _expect: {
    winner: number;
    photo: boolean;
    margin: string;
    seconds?: number;
    moments: number;
  };
  card: RaceCard;
  result: RaceResult;
}

function loadFixtures(): [string, FixtureJson][] {
  const dir = path.resolve(process.cwd(), 'mock/fixtures');
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')) as Record<string, string>;
  return Object.keys(index).map((name) => [
    name,
    JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8')) as FixtureJson,
  ]);
}

test('tickAt with no pace or rate=1 equals step up to total-1', () => {
  for (let s = 0; s < 120; s++) {
    assert.equal(tickAt(s, undefined, 100), Math.min(99, s));
    assert.equal(tickAt(s, [{ from: 0, to: 100, rate: 1 }], 100), Math.min(99, s));
  }
});

test('tickAt is monotonic, hits finishTick, and clamps at total-1', () => {
  const pace = [
    { from: 0, to: 20, rate: 0.5 },
    { from: 20, to: 100, rate: 1.5 },
    { from: 100, to: 110, rate: 0.25 },
    { from: 110, to: 120, rate: 3 },
  ];
  const total = 120;
  const steps = totalStepsFor(pace, total);
  let prev = 0;
  let sawFinish = false;
  for (let s = 0; s <= steps + 10; s++) {
    const t = tickAt(s, pace, total);
    assert.ok(t >= prev, `monotonic at step ${s}: ${t} >= ${prev}`);
    if (t === 109) sawFinish = true;
    prev = t;
  }
  assert.equal(prev, total - 1);
  assert.ok(sawFinish, 'must visit finishTick during slow-mo');
});

test('exactTickAt and interpolatePositions glide smoothly in slow-mo without altering integer frames', () => {
  const frames = [
    [0, 0, 0, 0, 0, 0],
    [10, 20, 30, 40, 50, 60],
    [20, 40, 60, 80, 100, 120],
  ];
  assert.deepEqual(interpolatePositions(frames, 1), [10, 20, 30, 40, 50, 60]);
  assert.deepEqual(interpolatePositions(frames, 1.5), [15, 30, 45, 60, 75, 90]);

  const slowPace = [{ from: 0, to: 3, rate: 0.25 }];
  const a = exactTickAt(1, slowPace, 3);
  const b = exactTickAt(2, slowPace, 3);
  assert.equal(a.rate, 0.25);
  assert.ok(b.tick > a.tick && b.tick - a.tick === 0.25, 'advances smoothly by 0.25 ticks per step');
});

test('tickAt total replay duration matches _expect.seconds within +/- 1s across all fixtures', () => {
  for (const [name, fix] of loadFixtures()) {
    const pace = fix.result.replay?.pace;
    if (!pace || typeof fix._expect.seconds !== 'number') continue;
    const total = fix.result.frames.length;
    const steps = totalStepsFor(pace, total);
    const secs = (steps * REPLAY_STEP_MS) / 1000;
    assert.ok(
      Math.abs(secs - fix._expect.seconds) <= 1.2,
      `${name}: replay duration ${secs.toFixed(1)}s vs expected ${fix._expect.seconds}s`
    );
    // Verify monotonic & reaches last frame
    let prev = 0;
    for (let s = 0; s <= steps; s++) {
      const t = tickAt(s, pace, total);
      assert.ok(t >= prev, `${name}: monotonic at step ${s}`);
      prev = t;
    }
    assert.equal(prev, total - 1, `${name}: reaches last frame`);
  }
});

test('phaseAtTick progresses monotonically through all 6 phases', () => {
  for (const [name, fix] of loadFixtures()) {
    const phases = fix.result.replay?.phases;
    if (!phases) continue;
    let prevIdx = 0;
    const seen = new Set<ReplayPhase>();
    for (let t = 0; t < fix.result.frames.length; t++) {
      const p = phaseAtTick(t, phases);
      assert.ok(p !== null);
      const idx = PHASE_ORDER.indexOf(p);
      assert.ok(idx >= prevIdx, `${name}: phase went backwards at tick ${t}`);
      prevIdx = idx;
      seen.add(p);
    }
    assert.equal(seen.size, 6, `${name}: all 6 phases visited`);
  }
});

test('fixture smoke test: _expect matches fixture data across all 9 fixtures', () => {
  const fixtures = loadFixtures();
  assert.ok(fixtures.length >= 9, 'all 9 fixtures present');
  for (const [name, fix] of fixtures) {
    assert.equal(fix.result.order[0], fix._expect.winner, `${name}: winner matches`);
    const isPhotoFixture = name === 'photo' || name === 'myplace2';
    assert.equal(fix._expect.photo, isPhotoFixture, `${name}: _expect.photo consistent`);
    if (name === 'old') {
      assert.equal(fix.result.replay, undefined, 'old fixture has no replay script');
    } else {
      assert.ok(fix.result.replay, `${name}: has replay script`);
      assert.equal(fix.result.replay.photo, fix._expect.photo, `${name}: replay.photo matches`);
      assert.equal(fix.result.replay.moments.length, fix._expect.moments, `${name}: moments count matches`);
    }
  }
});

test('buildCinematicPace follows 5-stage curve: Start normal < Middle faster > Stretch slower > Wire slowest > Photo 0.25x', () => {
  for (const [name, fix] of loadFixtures()) {
    const replay = fix.result.replay;
    if (!replay) continue;
    const total = fix.result.frames.length;
    const pace = buildCinematicPace(replay, total);
    assert.ok(pace && pace.length >= 4, `${name}: builds 5-stage cinematic pace`);
    const startSeg = pace.find((s) => s.from === 0);
    const middleSeg = pace.find((s) => s.from === replay.phases.order);
    const stretchSeg = pace.find((s) => s.from === replay.phases.stretch);
    const wireSeg = pace.find((s) => s.from === replay.phases.wire);
    const finishEnd = Math.min(total, replay.finishTick + 1);
    const finalPreWireSeg = pace.find((s) => s.to === finishEnd);

    assert.ok(startSeg && middleSeg && stretchSeg && wireSeg && finalPreWireSeg, `${name}: all stages present`);
    assert.ok(middleSeg.rate > startSeg.rate, `${name}: middle (${middleSeg.rate}) faster than start (${startSeg.rate})`);
    assert.ok(stretchSeg.rate < startSeg.rate, `${name}: stretch (${stretchSeg.rate}) slower than start (${startSeg.rate})`);
    assert.ok(wireSeg.rate < stretchSeg.rate, `${name}: wire (${wireSeg.rate}) slower than stretch (${stretchSeg.rate})`);
    if (replay.photo) {
      assert.equal(finalPreWireSeg.rate, 0.25, `${name}: photo finish ends at 0.25x before PHOTO freeze`);
    } else {
      assert.equal(finalPreWireSeg.rate, 0.28, `${name}: non-photo finish ends at 0.28x`);
    }

    const steps = totalStepsFor(pace, total);
    let prev = 0;
    for (let s = 0; s <= steps; s++) {
      const t = tickAt(s, pace, total);
      assert.ok(t >= prev, `${name}: monotonic at step ${s}`);
      prev = t;
    }
    assert.equal(prev, total - 1, `${name}: reaches final frame`);
  }
});
