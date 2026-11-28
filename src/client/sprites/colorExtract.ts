// Pure client-side Image-to-Palette color extractor for Moderator Horse Studio.
// Runs 100% in browser memory on a tiny 48x48 canvas; zero uploads, zero external calls, zero image storage.

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

function rgbDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

interface Bucket {
  rSum: number;
  gSum: number;
  bSum: number;
  count: number;
  score: number;
}

/**
 * Extracts up to `maxColors` mutually distinct dominant hex colors from an RGBA pixel buffer.
 * Ignores transparent pixels and near-pure white/black studio backgrounds when vivid hero colors exist.
 */
export function extractPaletteFromPixels(rgba: Uint8ClampedArray, maxColors = 4): string[] {
  const buckets = new Map<number, Bucket>();
  const fallbackBuckets = new Map<number, Bucket>();

  const addPixel = (map: Map<number, Bucket>, r: number, g: number, b: number, weight: number) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const existing = map.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count += 1;
      existing.score += weight;
    } else {
      map.set(key, { rSum: r, gSum: g, bSum: b, count: 1, score: weight });
    }
  };

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 128) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];

    const sat = saturation(r, g, b);
    const isNearWhite = r > 240 && g > 240 && b > 240;
    const isNearBlack = r < 16 && g < 16 && b < 16;

    // Slight boost for vivid hero colors so character armor/suits beat gray backdrops
    const weight = 1 + sat * 1.8;
    addPixel(fallbackBuckets, r, g, b, weight);
    if (!isNearWhite && !isNearBlack) {
      addPixel(buckets, r, g, b, weight);
    }
  }

  const source = buckets.size > 0 ? buckets : fallbackBuckets;
  if (source.size === 0) return ['#943F24', '#C83232'];

  const ranked = [...source.values()]
    .sort((a, b) => b.score - a.score)
    .map((bk) => [bk.rSum / bk.count, bk.gSum / bk.count, bk.bSum / bk.count] as [number, number, number]);

  const picked: [number, number, number][] = [];
  const minDist = 52;

  for (const rgb of ranked) {
    if (picked.every((p) => rgbDist(p, rgb) >= minDist)) {
      picked.push(rgb);
      if (picked.length >= maxColors) break;
    }
  }

  // Relax distance if image is monochromatic so we still provide at least 2 distinct shades
  if (picked.length < 2) {
    for (const rgb of ranked) {
      if (picked.every((p) => rgbDist(p, rgb) >= 24)) {
        picked.push(rgb);
        if (picked.length >= Math.min(2, maxColors)) break;
      }
    }
  }

  return picked.map(([r, g, b]) => rgbToHex(r, g, b));
}

/**
 * Reads a local image File purely in browser memory onto a tiny 48x48 canvas,
 * extracts its top dominant hex colors, and immediately releases the object URL.
 */
export async function extractPaletteFromFile(file: File, maxColors = 4): Promise<string[]> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image file'));
      el.src = url;
    });

    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return ['#943F24', '#C83232'];

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    return extractPaletteFromPixels(data, maxColors);
  } finally {
    URL.revokeObjectURL(url);
  }
}
