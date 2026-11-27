import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCESSORIES, liveStreak, nextStreak, podiumHay } from './stable.ts';

test('a winner always earns more Hay than 2nd place, even on a heavy favourite', () => {
  assert.equal(podiumHay(0, 19), 60); // 90%-backed favourite: points 19, Hay floored at 60
  assert.equal(podiumHay(0, 110), 110); // lone underdog winner
  assert.ok(podiumHay(0, 10) > podiumHay(1, 20));
  assert.deepEqual([podiumHay(1, 20), podiumHay(2, 10), podiumHay(3, 0)], [50, 30, 0]);
});

test('streak grows on consecutive days, holds on the same day, resets after a gap', () => {
  const d1 = nextStreak(null, 1);
  const d2 = nextStreak(d1, 2);
  assert.deepEqual(d2, { day: 2, length: 2 });
  assert.deepEqual(nextStreak(d2, 2), d2);
  assert.deepEqual(nextStreak(d2, 4), { day: 4, length: 1 });
  assert.equal(liveStreak(d2, 3), 2); // not tipped yet today: still alive
  assert.equal(liveStreak(d2, 4), 0); // missed a day
});

test('catalogue: 15 unique accessories with positive prices', () => {
  assert.equal(ACCESSORIES.length, 15);
  assert.equal(new Set(ACCESSORIES.map((a) => a.id)).size, 15);
  assert.ok(ACCESSORIES.every((a) => a.costHay > 0));
});
