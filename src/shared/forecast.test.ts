import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conditionsFromSeed, hashString } from './engine.ts';
import { forecastFor } from './forecast.ts';

const SEEDS = Array.from({ length: 4000 }, (_, i) => hashString(`forecast-test:${i}`));

test('forecast is deterministic and well-formed', () => {
  for (const seed of SEEDS.slice(0, 200)) {
    const f = forecastFor(3, seed);
    assert.deepEqual(f, forecastFor(3, seed));
    assert.equal(f.track.length, 4);
    assert.equal(f.dist.length, 3);
    assert.equal(Math.round(f.track.reduce((s, x) => s + x.chance, 0) * 100), 100);
    assert.equal(Math.round(f.dist.reduce((s, x) => s + x.chance, 0) * 100), 100);
    assert.ok(f.track[0].chance >= f.track[1].chance, 'most likely first');
  }
});

test('forecast is calibrated: the top call comes true about as often as it claims', () => {
  for (const part of ['track', 'dist'] as const) {
    let claimed = 0;
    let cameTrue = 0;
    for (const seed of SEEDS) {
      const top = forecastFor(1, seed)[part][0];
      const actual = conditionsFromSeed(seed)[part];
      claimed += top.chance;
      if (('track' in top ? top.track : top.dist) === actual) cameTrue++;
    }
    const gap = Math.abs(claimed / SEEDS.length - cameTrue / SEEDS.length);
    assert.ok(gap < 0.03, `${part}: claims ${(claimed / SEEDS.length).toFixed(3)}, true ${(cameTrue / SEEDS.length).toFixed(3)}`);
  }
});

test('forecast is useful: the top call is right more often than guessing the commonest track', () => {
  const right = SEEDS.filter((seed) => forecastFor(1, seed).track[0].track === conditionsFromSeed(seed).track).length;
  assert.ok(right / SEEDS.length > 0.6, `top call right ${(right / SEEDS.length).toFixed(2)} (always "dry" = 0.40)`);
});
