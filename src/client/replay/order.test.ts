import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runningOrder } from './order.ts';

test('runningOrder sorts descending by position', () => {
  const order = runningOrder([120, 450, 300, 900, 50, 720]);
  assert.deepEqual(order, [3, 5, 1, 2, 0, 4]);
});

test('runningOrder breaks ties by lower index first', () => {
  const order = runningOrder([0, 0, 0, 0, 0, 0]);
  assert.deepEqual(order, [0, 1, 2, 3, 4, 5]);

  const partialTie = runningOrder([500, 800, 500, 800, 200, 500]);
  assert.deepEqual(partialTie, [1, 3, 0, 2, 5, 4]);
});

test('runningOrder does not mutate input array', () => {
  const input = [30, 10, 50, 20, 40, 60];
  const copy = [...input];
  runningOrder(input);
  assert.deepEqual(input, copy);
});

test('runningOrder at finishTick puts fixture winner first', () => {
  const dir = path.resolve(process.cwd(), 'mock/fixtures');
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')) as Record<string, string>;
  for (const name of Object.keys(index)) {
    const fix = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8')) as {
      card: { horses: { id: number }[] };
      result: { order: number[]; frames: number[][]; replay?: { finishTick: number } };
    };
    const tick = fix.result.replay?.finishTick ?? fix.result.frames.findIndex((f) => f.some((p) => p >= 1000));
    assert.ok(tick >= 0, `${name}: valid finish tick`);
    const frame = fix.result.frames[tick];
    const leaderIdx = runningOrder(frame)[0];
    const leaderId = fix.card.horses[leaderIdx].id;
    // Winner at finishTick should be at >= 1000 (or tied at 1000 with winner)
    const winnerIdx = fix.card.horses.findIndex((h) => h.id === fix.result.order[0]);
    assert.ok(
      leaderId === fix.result.order[0] || frame[winnerIdx] >= frame[leaderIdx],
      `${name}: winner #${fix.result.order[0]} should lead or tie at finishTick ${tick}`
    );
  }
});
