import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closesAt, dateForDay, dayNumber, startOfUtcDate, utcDate } from './day.ts';

test('UTC dates ignore the local time zone', () => {
  assert.equal(utcDate(Date.UTC(2026, 11, 1, 23, 59, 59)), '2026-12-01');
  assert.equal(utcDate(Date.UTC(2026, 11, 2, 0, 0, 0)), '2026-12-02');
});

test('race day numbers', () => {
  assert.equal(dayNumber('2026-11-30', '2026-11-30'), 1);
  assert.equal(dayNumber('2026-11-30', '2026-12-08'), 9);
  assert.equal(dayNumber('2026-11-30', '2026-11-29'), 0, 'before launch');
  assert.equal(dateForDay('2026-11-30', 9), '2026-12-08');
  assert.equal(dateForDay('2026-12-31', 2), '2027-01-01', 'crosses the year');
  assert.throws(() => dateForDay('2026-11-30', 0));
});

test('tips close at the next 00:00 UTC', () => {
  assert.equal(closesAt('2026-12-01'), Date.UTC(2026, 11, 2));
});

test('malformed dates are rejected', () => {
  assert.throws(() => startOfUtcDate('2026-13-01'));
  assert.throws(() => startOfUtcDate('2026-02-30'));
  assert.throws(() => startOfUtcDate('yesterday'));
});
