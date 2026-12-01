import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPaletteFromPixels } from './colorExtract.ts';

function makeSolidBuffer(blocks: Array<{ r: number; g: number; b: number; a?: number; pixels: number }>): Uint8ClampedArray {
  const total = blocks.reduce((s, b) => s + b.pixels, 0);
  const buf = new Uint8ClampedArray(total * 4);
  let offset = 0;
  for (const blk of blocks) {
    const a = blk.a ?? 255;
    for (let i = 0; i < blk.pixels; i++) {
      buf[offset++] = blk.r;
      buf[offset++] = blk.g;
      buf[offset++] = blk.b;
      buf[offset++] = a;
    }
  }
  return buf;
}

test('extractPaletteFromPixels ignores white/transparent background and pulls Iron Man crimson + gold', () => {
  const rgba = makeSolidBuffer([
    { r: 255, g: 255, b: 255, pixels: 400 }, // white backdrop (ignored)
    { r: 0, g: 0, b: 0, a: 0, pixels: 200 }, // transparent (ignored)
    { r: 184, g: 29, b: 36, pixels: 180 }, // crimson armor
    { r: 242, g: 201, b: 76, pixels: 120 }, // gold faceplate
    { r: 92, g: 225, b: 230, pixels: 40 }, // arc reactor cyan
  ]);
  const palette = extractPaletteFromPixels(rgba, 4);
  assert.equal(palette.length, 3);
  assert.equal(palette[0], '#B81D24');
  assert.equal(palette[1], '#F2C94C');
  assert.equal(palette[2], '#5CE1E6');
});

test('extractPaletteFromPixels falls back cleanly for pure monochrome images', () => {
  const rgba = makeSolidBuffer([
    { r: 10, g: 10, b: 10, pixels: 100 },
    { r: 250, g: 250, b: 250, pixels: 80 },
  ]);
  const palette = extractPaletteFromPixels(rgba, 4);
  assert.ok(palette.length >= 2);
  assert.match(palette[0], /^#[0-9A-F]{6}$/);
  assert.match(palette[1], /^#[0-9A-F]{6}$/);
});

test('dominant image colors outrank a small vivid accent', () => {
  const rgba = makeSolidBuffer([
    { r: 112, g: 126, b: 135, pixels: 300 },
    { r: 173, g: 119, b: 75, pixels: 240 },
    { r: 58, g: 83, b: 113, pixels: 180 },
    { r: 220, g: 191, b: 125, pixels: 120 },
    { r: 255, g: 0, b: 0, pixels: 30 },
  ]);
  const palette = extractPaletteFromPixels(rgba, 12);
  assert.deepEqual(palette.slice(0, 4), ['#707E87', '#AD774B', '#3A5371', '#DCBF7D']);
  assert.equal(palette[4], '#FF0000');
});
