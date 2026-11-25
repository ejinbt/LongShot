import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTip } from './tip.ts';

test('valid tips', () => {
  assert.deepEqual(parseTip({ horseId: 2 }), { horseId: 2 });
  assert.deepEqual(parseTip({ horseId: 2, action: null }), { horseId: 2 });
  assert.deepEqual(parseTip({ horseId: 2, action: { kind: 'carrot', horseId: 2 } }), {
    horseId: 2,
    action: { kind: 'carrot', horseId: 2 },
  });
  assert.deepEqual(parseTip({ horseId: 1, action: { kind: 'bell', horseId: 6 }, extra: 'ignored' }), {
    horseId: 1,
    action: { kind: 'bell', horseId: 6 },
  });
});

test('invalid tips are rejected', () => {
  for (const bad of [
    null,
    'horse 2',
    {},
    { horseId: 0 },
    { horseId: 7 },
    { horseId: '2' },
    { horseId: 2.5 },
    { horseId: 2, action: 'carrot' },
    { horseId: 2, action: { kind: 'whip', horseId: 2 } },
    { horseId: 2, action: { kind: 'bell', horseId: 99 } },
  ]) {
    assert.equal(parseTip(bad), null, JSON.stringify(bad));
  }
});
