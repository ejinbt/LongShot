import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conditionsFromSeed, simulateRace } from './engine.ts';
import { headlines, moods } from './paddock.ts';
import { ROSTER } from './roster.ts';
import type { Horse } from './types.ts';

const HORSES: Horse[] = ROSTER.map(({ startForm, ...h }) => ({ ...h, form: [...startForm] }));
const SEEDS = Array.from({ length: 200 }, (_, i) => 9000 + i * 7919);
const NONE = { carrots: [0, 0, 0, 0, 0, 0], bells: [0, 0, 0, 0, 0, 0] };

/** Real aligned history from `n` races. */
function history(n: number, from = 100): number[][] {
  const h = HORSES.map(() => [] as number[]);
  for (let k = 0; k < n; k++) {
    const s = from + k;
    simulateRace(HORSES, conditionsFromSeed(s), NONE, s).order.forEach((id, p) => h[HORSES.findIndex((x) => x.id === id)].push(p + 1));
  }
  return h;
}

test('headlines: at most 2, deterministic, never about the crowd before the race', () => {
  for (const [i, seed] of SEEDS.entries()) {
    const hist = history(i % 12, seed);
    const c = conditionsFromSeed(seed);
    const lines = headlines(HORSES, c, hist, seed);
    assert.ok(lines.length >= 1 && lines.length <= 2, `seed ${seed}`);
    assert.deepEqual(lines, headlines(HORSES, c, hist, seed));
    for (const l of lines) assert.ok(!/\b(tips?|tipped|backed|carrots?|bells?)\b|%|favourite/i.test(l), `seed ${seed}: "${l}"`);
  }
});

test('headlines: day 1 (no real races) tells no streak, drought or rivalry', () => {
  for (const seed of SEEDS) {
    for (const l of headlines(HORSES, conditionsFromSeed(seed), HORSES.map(() => []), seed)) {
      assert.ok(!/in a row|on the trot|straight|hasn't won|without a win|is due|head to head/.test(l), l);
    }
  }
});

test('headlines: a streak headline means real straight wins', () => {
  let seen = 0;
  for (const [i, seed] of SEEDS.entries()) {
    const hist = history(4 + (i % 10), seed);
    for (const l of headlines(HORSES, conditionsFromSeed(seed), hist, seed)) {
      const m = l.match(/(\d+) in a row|number (\d+) on the trot|(\d+) straight/);
      if (!m) continue;
      seen++;
      const n = Number(m[1] ?? m[2] ?? m[3]);
      const h = HORSES.findIndex((x) => l.includes(x.name));
      assert.deepEqual(hist[h].slice(-(n - 1)), new Array(n - 1).fill(1), l);
    }
  }
  assert.ok(seen > 0, 'some streaks appear');
});

test('moods: one per horse, and every reason is true', () => {
  for (const seed of SEEDS) {
    const c = conditionsFromSeed(seed);
    const m = moods(HORSES, c, seed);
    assert.equal(m.length, HORSES.length);
    m.forEach((line, i) => {
      const h = HORSES[i];
      const fit = c.track === 'muddy' ? h.mud : c.track === 'snow' ? h.snow : c.track === 'night' ? h.night : 'neutral';
      if (line.includes('loves')) assert.equal(fit, 'loves', `${h.name}: ${line}`);
      if (line.includes('hates')) assert.equal(fit, 'hates', `${h.name}: ${line}`);
      if (line.includes('built for a sprint')) assert.ok(c.dist === 'sprint' && h.speed >= 4, line);
      if (line.includes('stay the marathon')) assert.ok(c.dist === 'marathon' && h.stamina >= 4, line);
      if (line.includes('loud crowd')) assert.ok(c.crowd === 'loud' && h.nerves === 'nervous', line);
    });
  }
});
