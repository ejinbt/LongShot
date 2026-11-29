import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hitRate, perRace, sharpScore } from './sharpest.ts';

test('sharpest: top-3 rate first, then points per race, then the longer record', () => {
  assert.equal(perRace(250, 8), 31.3);
  assert.equal(hitRate(9, 12), 75);
  assert.equal(perRace(0, 0), 0);
  // Steady beats one lucky upset: 5 top-3s in 7 (no win) beats 1 big win and nothing else.
  assert.ok(sharpScore(5, 5 * 15, 7) > sharpScore(1, 110, 7));
  // Same top-3 rate: more points per race ranks higher.
  assert.ok(sharpScore(6, 300, 10) > sharpScore(6, 200, 10));
  // Same rate and points per race: the longer record ranks higher.
  assert.ok(sharpScore(8, 400, 16) > sharpScore(4, 200, 8));
  // A better rate always wins, even against far more points per race.
  assert.ok(sharpScore(7, 70, 10) > sharpScore(6, 1100, 10));
});
