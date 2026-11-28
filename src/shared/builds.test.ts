import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDS, COATS, SILKS, DEFAULT_BUILD, cleanName, fieldWinRates, setUpField, setUpHorse } from './builds.ts';
import { ROSTER } from './roster.ts';

const race = (setups: Parameters<typeof setUpField>[0]) => setUpField(setups).map(({ startForm: _s, ...h }) => ({ ...h, form: [] as number[] }));

test('builds: with no setup the field is exactly the default horses (balance unchanged)', () => {
  const field = setUpField({});
  ROSTER.forEach((h, i) => {
    for (const k of ['id', 'name', 'speed', 'stamina', 'mud', 'snow', 'night', 'nerves'] as const) assert.equal(field[i][k], h[k], `${h.name} ${k}`);
    assert.deepEqual(field[i].startForm, h.startForm);
    assert.ok(field[i].type && /^#[0-9A-F]{6}$/i.test(field[i].coat!) && /^#[0-9A-F]{6}$/i.test(field[i].silk));
  });
  assert.equal(new Set(Object.values(DEFAULT_BUILD)).size, BUILDS.length, 'each default horse has its own build');
});

test('builds: a moderator setup changes name, colours and stats; a new horse has no made-up form', () => {
  const doom = setUpHorse(ROSTER[4], { name: 'Doctor Doom', build: 'sprinter', coat: 'green', silk: 'black' });
  assert.equal(doom.name, 'Doctor Doom');
  assert.equal(doom.speed, 5);
  assert.equal(doom.stamina, 2);
  assert.equal(doom.coat, COATS.find((x) => x.id === 'green')!.hex);
  assert.equal(doom.silk, SILKS.find((x) => x.id === 'black')!.hex);
  assert.deepEqual(doom.startForm, []);
  // Colours only: still the same horse, keeps its backstory.
  assert.deepEqual(setUpHorse(ROSTER[0], { coat: 'white' }).startForm, ROSTER[0].startForm);
  // Unknown ids fall back to the default.
  assert.equal(setUpHorse(ROSTER[0], { build: 'nope', coat: 'nope' }).speed, ROSTER[0].speed);
});

test('names: trimmed, 2-20 characters, no links or duplicates', () => {
  assert.deepEqual(cleanName('  Doctor   Doom ', []), { name: 'Doctor Doom' });
  assert.deepEqual(cleanName("Elena's Hope!", []), { name: "Elena's Hope!" });
  for (const bad of ['', 'x', 'a'.repeat(21), 'see r/funny', '/r/pics', 'u/spez', 'www.site.com', 'https://x.io', '<b>hi</b>', '@me'])
    assert.ok('error' in cleanName(bad, []), bad);
  assert.ok('error' in cleanName('duke thunder', ['Duke Thunder']));
});

test('field check: the default field is balanced, a lopsided one shows up', () => {
  const even = fieldWinRates(race({}), 30);
  assert.ok(Math.abs(even.reduce((a, b) => a + b, 0) - 1) < 0.01);
  for (const p of even) assert.ok(p > 0.08 && p < 0.3, `default ${even}`);
  // One star against five plodders: the check must flag it.
  const lopsided = fieldWinRates(race({ 1: { build: 'star' }, 2: { build: 'mudlark' }, 3: { build: 'mudlark' }, 4: { build: 'mudlark' }, 5: { build: 'mudlark' }, 6: { build: 'mudlark' } }), 30);
  assert.ok(Math.max(...lopsided) > 0.35, `lopsided ${lopsided}`);
});
