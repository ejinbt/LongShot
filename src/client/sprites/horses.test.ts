import test from 'node:test';
import assert from 'node:assert/strict';
import { COATS, SILKS } from '../../shared/builds.ts';
import { HORSE_PALETTES, resolveHorsePalette, setHorseColorOverrides } from './horses.ts';

test('resolveHorsePalette returns exact built-in palette for default horses and matching hexes', () => {
  setHorseColorOverrides([]);
  for (let id = 1; id <= 6; id++) {
    const base = HORSE_PALETTES[id];
    assert.deepEqual(resolveHorsePalette(id), base, `slot ${id} unchanged with no override`);
    assert.deepEqual(
      resolveHorsePalette(id, { coat: base.coat.toLowerCase(), silk: base.silk.toLowerCase() }),
      base,
      `slot ${id} unchanged when card hex matches default`
    );
  }
});

test('resolveHorsePalette derives distinct shades for all 12 COATS and 12 SILKS while keeping slot markings', () => {
  const hexRe = /^#[0-9A-F]{6}$/;
  for (const coat of COATS) {
    for (const silk of SILKS) {
      const pal = resolveHorsePalette(5, { coat: coat.hex, silk: silk.hex });
      assert.equal(pal.coat.toUpperCase(), coat.hex.toUpperCase());
      assert.equal(pal.silk.toUpperCase(), silk.hex.toUpperCase());
      assert.match(pal.coatDark, hexRe);
      assert.match(pal.coatLight, hexRe);
      assert.match(pal.mane, hexRe);
      assert.match(pal.silkDark, hexRe);
      assert.match(pal.silkAccent, hexRe);
      assert.notEqual(pal.coatDark, pal.coatLight, `coat ${coat.id} has visible light/dark contrast`);
      assert.equal(pal.silkPattern, HORSE_PALETTES[5].silkPattern, 'slot silkPattern preserved');
    }
  }
  // Verify registered card overrides work (including independent eyeColor, eyeStyle, bootColor) and clear cleanly
  setHorseColorOverrides([
    {
      id: 5,
      coat: '#4E9A5B',
      silk: '#1E1E24',
      eyeColor: '#3CE8FF',
      eyeStyle: 'fierce',
      bootColor: '#D9A638',
    },
  ]);
  const doctorDoom = resolveHorsePalette(5);
  assert.equal(doctorDoom.coat, '#4E9A5B');
  assert.equal(doctorDoom.silk, '#1E1E24');
  assert.equal(doctorDoom.silkAccent, '#FBF7EE');
  assert.equal(doctorDoom.eye, '#3CE8FF');
  assert.equal(doctorDoom.eyeStyle, 'fierce');
  assert.equal(doctorDoom.boot, '#D9A638');
  assert.equal(doctorDoom.hoof, '#D9A638');
  // Customizing Slot 6 (Starlight Prism) removes unicorn rainbow theme so mod colors look clean
  assert.equal(resolveHorsePalette(6).isUnicorn, true, 'default slot 6 stays unicorn');
  assert.equal(
    resolveHorsePalette(6, { coat: '#B81D24', silk: '#F2C94C' }).isUnicorn,
    false,
    'customized slot 6 becomes normal horse without rainbow theme'
  );
  setHorseColorOverrides([]);
  assert.deepEqual(resolveHorsePalette(5), HORSE_PALETTES[5]);
});
