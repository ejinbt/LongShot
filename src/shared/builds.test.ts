import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDS, COATS, SILKS, DEFAULT_BUILD, cleanName, fieldWinRates, minimalSetup, pendingHorses, setUpField, setUpHorse } from './builds.ts';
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

test('builds: a moderator setup changes name and colours, never stats; a new name has no made-up form', () => {
  const doom = setUpHorse(ROSTER[4], { name: 'Doctor Doom', build: 'sprinter', coat: 'green', silk: 'black' });
  assert.equal(doom.name, 'Doctor Doom');
  for (const k of ['speed', 'stamina', 'mud', 'snow', 'night', 'nerves'] as const) assert.equal(doom[k], ROSTER[4][k], `stats locked: ${k}`);
  assert.equal(minimalSetup(5, { name: 'Doctor Doom', build: 'sprinter' })?.build, undefined, 'a build is never saved');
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
  // Saved builds (old saves, or a client that still sends one) can't tilt the field.
  const tried = fieldWinRates(race({ 1: { build: 'star' }, 2: { build: 'mudlark' }, 3: { build: 'mudlark' }, 4: { build: 'mudlark' }, 5: { build: 'mudlark' }, 6: { build: 'mudlark' } }), 30);
  assert.deepEqual(tried, even);
});

test('mod studio: custom hex colours, eyes and boots; looks keep the form history', () => {
  const h = setUpHorse(ROSTER[0], { coat: '#b81d24', silk: '#F2C94C', eyeColor: '#3ce8ff', eyeStyle: 'glowing', bootColor: '#D9A638' });
  assert.equal(h.coat, '#B81D24');
  assert.equal(h.silk, '#F2C94C');
  assert.equal(h.eyeColor, '#3CE8FF');
  assert.equal(h.eyeStyle, 'glowing');
  assert.equal(h.bootColor, '#D9A638');
  assert.deepEqual(h.startForm, ROSTER[0].startForm, 'looks only: same horse');
  // Bad values never reach the card.
  const bad = setUpHorse(ROSTER[0], { coat: '#12', eyeColor: 'red', eyeStyle: 'laser' as never });
  assert.equal(bad.coat, COATS[0].hex);
  assert.ok(!('eyeColor' in bad) && !('eyeStyle' in bad));
});

test('mod studio: only what differs from the default is stored', () => {
  assert.equal(minimalSetup(1, { name: ROSTER[0].name, build: 'sprinter', coat: 'bay', silk: SILKS[0].hex, eyeStyle: 'classic' }), null);
  assert.equal(minimalSetup(1, { coat: '#943f24' }), null, 'custom hex equal to the default coat');
  assert.deepEqual(minimalSetup(1, { name: 'Iron Gallop', coat: '#B81D24', build: 'nope', eyeStyle: 'starry', bootColor: 'x' }), {
    name: 'Iron Gallop',
    coat: '#B81D24',
    eyeStyle: 'starry',
  });
});

test('mod studio: pending horses are the saved changes not on the card yet', () => {
  const today = race({});
  assert.deepEqual(pendingHorses(today, {}), [], 'nothing saved');
  // Old cards have no coat/type: not a change.
  assert.deepEqual(pendingHorses(today.map(({ coat: _c, type: _t, ...h }) => h), {}), []);
  const saved = { 5: { name: 'Doctor Doom', build: 'sprinter' }, 2: { eyeStyle: 'glowing' as const } };
  const pending = pendingHorses(today, saved);
  assert.deepEqual(pending.map((h) => h.id), [2, 5]);
  assert.equal(pending[1].name, 'Doctor Doom');
  assert.equal(pending[1].speed, ROSTER[4].speed, 'stats locked');
  // Next day the card has it: nothing waiting.
  assert.deepEqual(pendingHorses(race(saved), saved), []);
  // A reset that hasn't raced yet is still waiting (back to the default).
  assert.deepEqual(pendingHorses(race(saved), {}).map((h) => h.id), [2, 5]);
});

test('names: slurs are refused, and a bad name saved before the filter falls back to the default', () => {
  assert.ok('error' in cleanName('Captain N1gga', []));
  assert.deepEqual(cleanName('Grape Escape', []), { name: 'Grape Escape' });
  const h = setUpHorse(ROSTER[0], { name: 'Captain Nigga', coat: 'white' });
  assert.equal(h.name, ROSTER[0].name);
  assert.deepEqual(h.startForm, ROSTER[0].startForm, 'same horse, keeps its form');
});
