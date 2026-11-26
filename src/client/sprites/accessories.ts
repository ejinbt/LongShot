// 15 Handcrafted 16-bit Pixel-Art Horse Accessories across 3 slots (Head, Face/Neck, Legs/Hooves)
// Designed to anchor cleanly on all 6 horses across 32x32 portraits and 40x28 animated sprites.

export type AccessorySlot = 'head' | 'neck' | 'hooves';

export type AccessoryId =
  // Headgear (6)
  | 'gold_crown'
  | 'cowboy_hat'
  | 'top_hat'
  | 'wizard_hat'
  | 'flower_crown'
  | 'halo'
  // Face & Neck (5)
  | 'pixel_shades'
  | 'monocle'
  | 'red_scarf'
  | 'royal_cape'
  | 'garland'
  // Legs & Hooves (4)
  | 'gold_shoes'
  | 'racing_boots'
  | 'leg_wraps'
  | 'flame_hooves';

export interface HorseOutfit {
  head?: AccessoryId;
  neck?: AccessoryId;
  hooves?: AccessoryId;
}

export interface AccessoryDef {
  id: AccessoryId;
  name: string;
  slot: AccessorySlot;
  costHay: number;
  tagline: string;
}

export const ACCESSORIES: readonly AccessoryDef[] = [
  // Headgear (6)
  { id: 'flower_crown', name: 'Rose Crown', slot: 'head', costHay: 120, tagline: 'Woven blossoms & turf leaves' },
  { id: 'cowboy_hat', name: 'Cowboy Hat', slot: 'head', costHay: 140, tagline: 'Wide-brim saddle Stetson' },
  { id: 'top_hat', name: 'Derby Top Hat', slot: 'head', costHay: 160, tagline: 'Classic silk Ascot hat' },
  { id: 'wizard_hat', name: 'Star Wizard Hat', slot: 'head', costHay: 200, tagline: 'Midnight spire with gold stars' },
  { id: 'gold_crown', name: 'Gold Crown', slot: 'head', costHay: 220, tagline: 'Jeweled royal turf crown' },
  { id: 'halo', name: 'Golden Halo', slot: 'head', costHay: 240, tagline: 'Floating luminous ring' },

  // Face & Neck (5)
  { id: 'red_scarf', name: 'Crimson Scarf', slot: 'neck', costHay: 90, tagline: 'Fluttering striped knit scarf' },
  { id: 'pixel_shades', name: 'Turf Shades', slot: 'neck', costHay: 100, tagline: 'Cool retro track sunglasses' },
  { id: 'monocle', name: 'Brass Monocle', slot: 'neck', costHay: 110, tagline: 'Polished lens & gold chain' },
  { id: 'garland', name: "Winner's Roses", slot: 'neck', costHay: 180, tagline: 'Champion rose neck wreath' },
  { id: 'royal_cape', name: 'Velvet Cape', slot: 'neck', costHay: 250, tagline: 'Royal violet ermine cloak' },

  // Legs & Hooves (4)
  { id: 'leg_wraps', name: 'Turf Leg Wraps', slot: 'hooves', costHay: 80, tagline: 'Striped emerald & gold wraps' },
  { id: 'racing_boots', name: 'Racing Boots', slot: 'hooves', costHay: 110, tagline: 'Pro crimson track boots' },
  { id: 'gold_shoes', name: 'Gold Horseshoes', slot: 'hooves', costHay: 150, tagline: 'Gleaming 24k lucky hooves' },
  { id: 'flame_hooves', name: 'Flame Hooves', slot: 'hooves', costHay: 260, tagline: 'Blazing embers every stride' },
] as const;

export const ACCESSORY_BY_ID: Record<AccessoryId, AccessoryDef> = Object.fromEntries(
  ACCESSORIES.map((a) => [a.id, a])
) as Record<AccessoryId, AccessoryDef>;

export const NAME_CLAIM_COST_HAY = 500;

type PixelRect = [dx: number, dy: number, w: number, h: number, color: string];

function fillRects(
  ctx: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  scale: number,
  rects: readonly PixelRect[]
) {
  for (const [dx, dy, w, h, color] of rects) {
    ctx.fillStyle = color;
    ctx.fillRect(
      Math.round(originX + dx * scale),
      Math.round(originY + dy * scale),
      Math.max(1, Math.round(w * scale)),
      Math.max(1, Math.round(h * scale))
    );
  }
}

/* ============================================================================
   1. ANIMATED 40x28 SPRITE OVERLAYS (In-Race, Gate Idle, Stumble, Splash)
   ============================================================================ */

export interface SpriteAnchorContext {
  grid: string[];
  eyeRow: number;
  eyeCol: number;
  frameIdx: number;
  isUnicorn?: boolean;
}

/**
 * Draws equipped Head, Face/Neck, and Legs/Hooves accessories onto a 40x28 horse sprite.
 * Hoof/leg wearables dynamically inspect `'F'` (hoof) and lower `'W'` (ankle) pixels so they
 * track every gallop, idle, and stumble frame with 100% pixel accuracy.
 */
export function drawSpriteAccessories(
  ctx: CanvasRenderingContext2D,
  outfit: HorseOutfit | undefined,
  x: number,
  y: number,
  scale: number,
  anchor: SpriteAnchorContext
): void {
  if (!outfit) return;
  const { grid, eyeRow, eyeCol, frameIdx } = anchor;

  // 1. LEGS & HOOVES (drawn dynamically directly on every hoof 'F' & ankle 'W' pixel!)
  if (outfit.hooves) {
    drawSpriteHoofAccessory(ctx, outfit.hooves, grid, x, y, scale, frameIdx);
  }

  // 2. FACE & NECK (anchored relative to eyeRow, eyeCol)
  if (outfit.neck && eyeRow >= 0 && eyeCol >= 0) {
    drawSpriteNeckAccessory(ctx, outfit.neck, x, y, scale, eyeCol, eyeRow, frameIdx);
  }

  // 3. HEADGEAR (anchored directly above the ears/poll relative to eyeRow, eyeCol)
  if (outfit.head && eyeRow >= 0 && eyeCol >= 0) {
    drawSpriteHeadAccessory(ctx, outfit.head, x, y, scale, eyeCol, eyeRow, frameIdx);
  }
}

function drawSpriteHoofAccessory(
  ctx: CanvasRenderingContext2D,
  id: AccessoryId,
  grid: string[],
  x: number,
  y: number,
  scale: number,
  frameIdx: number
) {
  const sz = Math.ceil(scale);
  const px = (c: number) => Math.round(x + c * scale);
  const py = (r: number) => Math.round(y + r * scale);
  let hoofCount = 0;

  for (let row = 16; row < grid.length; row++) {
    const line = grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === 'W') {
        if (id === 'racing_boots') {
          ctx.fillStyle = row % 2 === 0 ? '#C83232' : '#FAF6EC';
          ctx.fillRect(px(col), py(row), sz, sz);
        } else if (id === 'leg_wraps') {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#1F7A68' : '#F2C94C';
          ctx.fillRect(px(col), py(row), sz, sz);
        } else if (id === 'flame_hooves') {
          ctx.fillStyle = '#E8531A';
          ctx.fillRect(px(col), py(row), sz, sz);
        }
      } else if (ch === 'F') {
        hoofCount++;
        if (id === 'gold_shoes') {
          ctx.fillStyle = hoofCount % 2 === 0 ? '#FFE57F' : '#E5AE2B';
          ctx.fillRect(px(col), py(row), sz, sz);
          if ((hoofCount + frameIdx) % 4 === 0) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(px(col), py(row - 1), sz, sz);
          }
        } else if (id === 'racing_boots') {
          ctx.fillStyle = '#7D1919';
          ctx.fillRect(px(col), py(row), sz, sz);
        } else if (id === 'leg_wraps') {
          ctx.fillStyle = '#185448';
          ctx.fillRect(px(col), py(row), sz, sz);
        } else if (id === 'flame_hooves') {
          const flick = (frameIdx + col) % 3;
          ctx.fillStyle = flick === 0 ? '#FFF275' : '#FF7B1C';
          ctx.fillRect(px(col), py(row), sz, sz);
          // Trailing fire ember flickering behind the hoof
          if (col > 1 && (col + frameIdx) % 2 === 0) {
            ctx.fillStyle = flick === 1 ? '#FF3B1F' : '#FFB830';
            ctx.fillRect(px(col - 1), py(row - (flick === 0 ? 1 : 0)), sz, sz);
          }
        }
      }
    }
  }
}

function drawSpriteNeckAccessory(
  ctx: CanvasRenderingContext2D,
  id: AccessoryId,
  x: number,
  y: number,
  scale: number,
  eyeCol: number,
  eyeRow: number,
  frameIdx: number
) {
  const ox = x + eyeCol * scale;
  const oy = y + eyeRow * scale;
  const flutter = frameIdx % 2 === 0 ? 0 : 1;

  switch (id) {
    case 'pixel_shades':
      fillRects(ctx, ox, oy, scale, [
        [-2, 0, 5, 1, '#9FB4C8'],
        [-1, -1, 4, 2, '#141212'],
        [0, 0, 2, 1, '#2B5B84'],
        [1, -1, 1, 1, '#E8F6FF'],
      ]);
      break;

    case 'monocle':
      fillRects(ctx, ox, oy, scale, [
        [-1, -1, 3, 1, '#E5B43B'],
        [-1, 1, 3, 1, '#E5B43B'],
        [-1, 0, 1, 1, '#E5B43B'],
        [1, 0, 1, 1, '#FFF3B0'],
        [0, 0, 1, 1, '#CFEFFF'],
        [-2, 1, 1, 2, '#C89222'],
        [-3, 3, 1, 1, '#E5B43B'],
      ]);
      break;

    case 'red_scarf':
      fillRects(ctx, ox, oy, scale, [
        [-6, 3, 5, 2, '#B82525'],
        [-5, 3, 3, 1, '#E03E3E'],
        [-3, 4, 1, 1, '#F2C94C'],
        // Trailing wind-swept scarf tails
        [-8, 3 + flutter, 3, 1, '#C83232'],
        [-10, 4 - flutter, 3, 1, '#F2C94C'],
        [-11, 4 - flutter, 1, 1, '#B82525'],
      ]);
      break;

    case 'royal_cape':
      fillRects(ctx, ox, oy, scale, [
        // Gold clasp at throat
        [-6, 3, 2, 1, '#F2C94C'],
        // Billowing velvet cape draped behind the jockey across the croup
        [-15, 2 + flutter, 9, 2, '#5E248C'],
        [-17, 3 + flutter, 10, 2, '#7A35B0'],
        [-18, 4 + flutter, 9, 2, '#4A1970'],
        // White ermine & gold trim edge
        [-18, 5 + flutter, 8, 1, '#FAF6EC'],
        [-17, 4 + flutter, 1, 1, '#F2C94C'],
        [-13, 4 + flutter, 1, 1, '#F2C94C'],
      ]);
      break;

    case 'garland':
      fillRects(ctx, ox, oy, scale, [
        [-6, 2, 2, 3, '#2D6A35'],
        [-5, 3, 4, 2, '#3D8C46'],
        [-3, 4, 3, 2, '#2D6A35'],
        // Crimson & gold winner roses
        [-5, 2, 1, 1, '#D92B2B'],
        [-4, 4, 1, 1, '#FF5C5C'],
        [-2, 4, 1, 1, '#D92B2B'],
        [-3, 3, 1, 1, '#F2C94C'],
      ]);
      break;
  }
}

function drawSpriteHeadAccessory(
  ctx: CanvasRenderingContext2D,
  id: AccessoryId,
  x: number,
  y: number,
  scale: number,
  eyeCol: number,
  eyeRow: number,
  frameIdx: number
) {
  // Poll / ear crown sits at (eyeCol - 4, eyeRow - 3) across every sprite frame
  const ox = x + (eyeCol - 4) * scale;
  const oy = y + (eyeRow - 3) * scale;
  const bob = frameIdx % 2 === 0 ? 0 : -0.4;

  switch (id) {
    case 'gold_crown':
      fillRects(ctx, ox, oy, scale, [
        [-1, -2, 6, 2, '#1B1411'],
        [-1, -1, 6, 1, '#B8841E'],
        [0, -2, 4, 2, '#F2C94C'],
        [-1, -3, 1, 2, '#F2C94C'],
        [1, -4, 2, 2, '#FFE88A'],
        [4, -3, 1, 2, '#F2C94C'],
        // Ruby & sapphire jewels
        [0, -1, 1, 1, '#D92B2B'],
        [2, -1, 1, 1, '#2D7DD2'],
        [3, -1, 1, 1, '#D92B2B'],
      ]);
      break;

    case 'cowboy_hat':
      fillRects(ctx, ox, oy, scale, [
        [-3, -1, 10, 1, '#4A2B15'],
        [-2, -2, 8, 1, '#7D4B26'],
        [-1, -4, 6, 2, '#965C32'],
        [0, -4, 4, 1, '#B37342'],
        // Crimson hatband
        [-1, -2, 6, 1, '#B82525'],
        [1, -2, 2, 1, '#F2C94C'],
      ]);
      break;

    case 'top_hat':
      fillRects(ctx, ox, oy, scale, [
        [-2, -1, 8, 1, '#141212'],
        [-1, -5, 6, 4, '#242126'],
        [0, -5, 2, 3, '#3F3A42'],
        // Gold satin ribbon
        [-1, -2, 6, 1, '#D9A638'],
      ]);
      break;

    case 'wizard_hat':
      fillRects(ctx, ox, oy, scale, [
        [-3, -1, 10, 1, '#191C42'],
        [-2, -2, 8, 1, '#282E6B'],
        [-1, -4, 5, 2, '#343D8C'],
        [0, -5, 3, 1, '#343D8C'],
        [1, -6, 2, 1, '#4A56B8'],
        // Gold stars
        [0, -3, 1, 1, '#FFE47A'],
        [2, -2, 1, 1, '#FFE47A'],
      ]);
      break;

    case 'flower_crown':
      fillRects(ctx, ox, oy, scale, [
        [-1, -1, 7, 2, '#2F6E36'],
        [0, -2, 5, 1, '#48964F'],
        [-1, -2, 2, 1, '#FF6B9D'],
        [2, -2, 2, 1, '#FFD93D'],
        [4, -1, 2, 1, '#C77DFF'],
        [1, -1, 1, 1, '#FFF5D6'],
      ]);
      break;

    case 'halo':
      fillRects(ctx, ox, oy + bob * scale, scale, [
        [-1, -5, 6, 1, '#FFF6B8'],
        [-2, -4, 2, 1, '#F2C94C'],
        [4, -4, 2, 1, '#F2C94C'],
        [-1, -3, 6, 1, '#D99B26'],
      ]);
      break;
  }
}

/* ============================================================================
   2. 32x32 PORTRAIT OVERLAYS (Paddock Tiles, Spotlight Hero, Ticket, Winner)
   ============================================================================ */

export function drawPortraitAccessories(
  ctx: CanvasRenderingContext2D,
  outfit: HorseOutfit | undefined,
  scale: number,
  isUnicorn = false
): void {
  if (!outfit) return;

  // 1. Face & Neck on 32x32 portrait (eye is at col 19..21, row 10..11; neck at col 8..19, row 23..30)
  if (outfit.neck) {
    switch (outfit.neck) {
      case 'pixel_shades':
        fillRects(ctx, 0, 0, scale, [
          [17, 9, 8, 1, '#B4C7D9'],
          [18, 10, 6, 3, '#121010'],
          [19, 10, 4, 2, '#254C73'],
          [20, 10, 1, 1, '#FFFFFF'],
          [21, 11, 1, 1, '#AEE2FF'],
          [13, 10, 5, 1, '#8CA2B8'],
        ]);
        break;

      case 'monocle':
        fillRects(ctx, 0, 0, scale, [
          [18, 9, 5, 1, '#D9A226'],
          [18, 13, 5, 1, '#D9A226'],
          [18, 10, 1, 3, '#D9A226'],
          [22, 10, 1, 3, '#FFE68A'],
          [19, 10, 3, 3, 'rgba(186, 232, 255, 0.35)'],
          [20, 10, 1, 1, '#FFFFFF'],
          // Delicate gold chain down the cheek
          [18, 14, 1, 2, '#C89222'],
          [17, 16, 1, 2, '#E5B43B'],
          [16, 18, 1, 2, '#C89222'],
          [15, 20, 1, 3, '#E5B43B'],
        ]);
        break;

      case 'red_scarf':
        fillRects(ctx, 0, 0, scale, [
          [6, 23, 15, 4, '#A81E1E'],
          [7, 24, 13, 2, '#D93838'],
          [9, 23, 2, 4, '#F2C94C'],
          [15, 23, 2, 4, '#F2C94C'],
          // Flowing scarf ends
          [4, 26, 4, 4, '#C83232'],
          [5, 28, 2, 1, '#F2C94C'],
          [3, 29, 3, 2, '#A81E1E'],
        ]);
        break;

      case 'royal_cape':
        fillRects(ctx, 0, 0, scale, [
          [3, 24, 16, 7, '#5A2187'],
          [4, 25, 14, 5, '#7A35B0'],
          // White ermine collar & gold clasp
          [6, 23, 13, 2, '#FAF6EC'],
          [8, 24, 1, 1, '#1C1915'],
          [12, 24, 1, 1, '#1C1915'],
          [16, 24, 1, 1, '#1C1915'],
          [17, 23, 3, 2, '#F2C94C'],
          [18, 23, 1, 1, '#D92B2B'],
        ]);
        break;

      case 'garland':
        fillRects(ctx, 0, 0, scale, [
          [6, 23, 14, 4, '#275E2F'],
          [7, 24, 12, 2, '#3E8C49'],
          // Crimson roses & gold buds
          [7, 23, 2, 2, '#D92B2B'],
          [8, 23, 1, 1, '#FF8080'],
          [11, 24, 2, 2, '#D92B2B'],
          [12, 24, 1, 1, '#FF8080'],
          [15, 23, 2, 2, '#D92B2B'],
          [16, 23, 1, 1, '#FF8080'],
          [10, 23, 1, 1, '#F2C94C'],
          [14, 25, 1, 1, '#F2C94C'],
        ]);
        break;
    }
  }

  // 2. Headgear on 32x32 portrait (ears sit at col 11..20, row 2..6)
  // Shift slightly left on Unicorn so the spiral horn at col 21..28 stays completely clear!
  const hx = isUnicorn ? -2 : 0;
  if (outfit.head) {
    switch (outfit.head) {
      case 'gold_crown':
        fillRects(ctx, hx * scale, 0, scale, [
          [10, 4, 11, 3, '#1B1411'],
          [11, 5, 9, 2, '#C89222'],
          [11, 4, 9, 1, '#F2C94C'],
          // 3 royal crown prongs
          [11, 1, 2, 3, '#F2C94C'],
          [14, 0, 3, 4, '#FFE88A'],
          [18, 1, 2, 3, '#F2C94C'],
          // Jewels
          [12, 5, 1, 1, '#D92B2B'],
          [15, 5, 1, 1, '#2D7DD2'],
          [18, 5, 1, 1, '#D92B2B'],
        ]);
        break;

      case 'cowboy_hat':
        fillRects(ctx, hx * scale, 0, scale, [
          [7, 5, 17, 2, '#4A2B15'],
          [8, 4, 15, 1, '#7D4B26'],
          [10, 1, 11, 3, '#965C32'],
          [11, 1, 9, 1, '#B37342'],
          [14, 1, 3, 1, '#7D4B26'], // Stetson crease
          [10, 4, 11, 1, '#B82525'], // Crimson band
          [14, 4, 3, 1, '#F2C94C'], // Gold buckle
        ]);
        break;

      case 'top_hat':
        fillRects(ctx, hx * scale, 0, scale, [
          [8, 5, 15, 2, '#141212'],
          [10, 0, 11, 5, '#242126'],
          [11, 0, 3, 4, '#45404A'],
          [10, 4, 11, 1, '#D9A638'],
        ]);
        break;

      case 'wizard_hat':
        fillRects(ctx, hx * scale, 0, scale, [
          [7, 5, 17, 2, '#181B40'],
          [9, 4, 13, 1, '#282E6B'],
          [11, 2, 9, 2, '#343D8C'],
          [13, 1, 5, 1, '#424EAD'],
          [15, 0, 3, 1, '#5867D4'],
          // Stars
          [12, 3, 1, 1, '#FFE47A'],
          [16, 2, 1, 1, '#FFE47A'],
          [18, 4, 1, 1, '#FFE47A'],
        ]);
        break;

      case 'flower_crown':
        fillRects(ctx, hx * scale, 0, scale, [
          [10, 4, 11, 3, '#2D6A35'],
          [11, 3, 9, 2, '#48964F'],
          [10, 3, 3, 2, '#FF6B9D'],
          [11, 3, 1, 1, '#FFE3EE'],
          [14, 2, 3, 2, '#FFD93D'],
          [15, 2, 1, 1, '#FFFCE0'],
          [18, 3, 3, 2, '#C77DFF'],
          [19, 3, 1, 1, '#F3E3FF'],
        ]);
        break;

      case 'halo': {
        const haloShift = isUnicorn ? -4 : 0;
        fillRects(ctx, haloShift * scale, 0, scale, [
          [10, 0, 10, 1, '#FFF8C4'],
          [9, 1, 2, 1, '#F2C94C'],
          [19, 1, 2, 1, '#F2C94C'],
          [10, 2, 10, 1, '#D99B26'],
        ]);
        break;
      }
    }
  }

  // 3. Legs/Hooves mini crest badge (bottom-left of 32x32 portrait so players see hoof gear on portraits too!)
  if (outfit.hooves) {
    drawPortraitHoofBadge(ctx, outfit.hooves, scale);
  }
}

function drawPortraitHoofBadge(ctx: CanvasRenderingContext2D, id: AccessoryId, scale: number) {
  const bx = 1;
  const by = 22;
  // Tiny dark-framed 9x9 emblem in bottom-left corner
  fillRects(ctx, bx * scale, by * scale, scale, [
    [0, 0, 9, 9, '#1B1411'],
    [1, 1, 7, 7, '#FBF6E8'],
  ]);

  if (id === 'gold_shoes') {
    fillRects(ctx, (bx + 1) * scale, (by + 1) * scale, scale, [
      [1, 1, 1, 4, '#E5AE2B'],
      [5, 1, 1, 4, '#E5AE2B'],
      [2, 5, 3, 1, '#FFE57F'],
      [1, 1, 1, 1, '#FFFFFF'],
    ]);
  } else if (id === 'racing_boots') {
    fillRects(ctx, (bx + 1) * scale, (by + 1) * scale, scale, [
      [2, 1, 3, 3, '#C83232'],
      [2, 2, 3, 1, '#FAF6EC'],
      [1, 4, 5, 2, '#7D1919'],
    ]);
  } else if (id === 'leg_wraps') {
    fillRects(ctx, (bx + 1) * scale, (by + 1) * scale, scale, [
      [2, 1, 3, 5, '#1F7A68'],
      [2, 2, 3, 1, '#F2C94C'],
      [2, 4, 3, 1, '#F2C94C'],
    ]);
  } else if (id === 'flame_hooves') {
    fillRects(ctx, (bx + 1) * scale, (by + 1) * scale, scale, [
      [3, 1, 1, 2, '#FF3B1F'],
      [2, 2, 3, 3, '#FF7B1C'],
      [3, 3, 1, 2, '#FFF275'],
      [2, 5, 3, 1, '#D92B2B'],
    ]);
  }
}

/* ============================================================================
   3. STANDALONE 16x16 ACCESSORY ICON RENDERER (For Stable Shop & Preview Cards)
   ============================================================================ */

export function renderAccessoryIconToCanvas(
  canvas: HTMLCanvasElement,
  id: AccessoryId,
  scale = 3
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = 16 * scale;
  canvas.height = 16 * scale;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  switch (id) {
    case 'gold_crown':
      fillRects(ctx, 0, 0, scale, [
        [2, 9, 12, 4, '#1B1411'],
        [3, 10, 10, 2, '#C89222'],
        [3, 8, 10, 2, '#F2C94C'],
        [3, 4, 2, 4, '#F2C94C'],
        [7, 3, 2, 5, '#FFE88A'],
        [11, 4, 2, 4, '#F2C94C'],
        [4, 10, 2, 1, '#D92B2B'],
        [7, 10, 2, 1, '#2D7DD2'],
        [10, 10, 2, 1, '#D92B2B'],
      ]);
      break;

    case 'cowboy_hat':
      fillRects(ctx, 0, 0, scale, [
        [1, 10, 14, 2, '#4A2B15'],
        [2, 9, 12, 1, '#7D4B26'],
        [4, 4, 8, 5, '#965C32'],
        [5, 4, 6, 1, '#B37342'],
        [7, 4, 2, 2, '#7D4B26'],
        [4, 8, 8, 1, '#B82525'],
        [7, 8, 2, 1, '#F2C94C'],
      ]);
      break;

    case 'top_hat':
      fillRects(ctx, 0, 0, scale, [
        [2, 11, 12, 2, '#141212'],
        [4, 3, 8, 8, '#242126'],
        [5, 4, 2, 5, '#4A4450'],
        [4, 9, 8, 2, '#D9A638'],
      ]);
      break;

    case 'wizard_hat':
      fillRects(ctx, 0, 0, scale, [
        [1, 11, 14, 2, '#181B40'],
        [3, 9, 10, 2, '#282E6B'],
        [5, 6, 6, 3, '#343D8C'],
        [6, 4, 4, 2, '#424EAD'],
        [8, 2, 3, 2, '#5867D4'],
        [6, 7, 1, 1, '#FFE47A'],
        [9, 9, 1, 1, '#FFE47A'],
      ]);
      break;

    case 'flower_crown':
      fillRects(ctx, 0, 0, scale, [
        [2, 7, 12, 4, '#2D6A35'],
        [3, 6, 10, 2, '#48964F'],
        [2, 5, 3, 3, '#FF6B9D'],
        [3, 6, 1, 1, '#FFF0F5'],
        [6, 4, 4, 3, '#FFD93D'],
        [7, 5, 2, 1, '#FFFCE0'],
        [11, 5, 3, 3, '#C77DFF'],
        [12, 6, 1, 1, '#F5E8FF'],
      ]);
      break;

    case 'halo':
      fillRects(ctx, 0, 0, scale, [
        [3, 5, 10, 2, '#FFF8C4'],
        [2, 7, 2, 2, '#F2C94C'],
        [12, 7, 2, 2, '#F2C94C'],
        [3, 9, 10, 2, '#D99B26'],
      ]);
      break;

    case 'pixel_shades':
      fillRects(ctx, 0, 0, scale, [
        [1, 6, 14, 2, '#141212'],
        [2, 7, 5, 4, '#141212'],
        [9, 7, 5, 4, '#141212'],
        [3, 8, 3, 2, '#26384A'],
        [10, 8, 3, 2, '#26384A'],
        [3, 8, 1, 1, '#FFFFFF'],
        [10, 8, 1, 1, '#FFFFFF'],
      ]);
      break;

    case 'monocle':
      fillRects(ctx, 0, 0, scale, [
        [4, 3, 6, 1, '#D9A226'],
        [4, 9, 6, 1, '#D9A226'],
        [3, 4, 1, 5, '#D9A226'],
        [10, 4, 1, 5, '#FFE68A'],
        [4, 4, 6, 5, '#B8E8FF'],
        [5, 5, 2, 1, '#FFFFFF'],
        [10, 9, 1, 2, '#C89222'],
        [11, 11, 1, 3, '#E5B43B'],
      ]);
      break;

    case 'red_scarf':
      fillRects(ctx, 0, 0, scale, [
        [2, 4, 12, 4, '#B82525'],
        [3, 5, 10, 2, '#E03E3E'],
        [5, 4, 2, 4, '#F2C94C'],
        [9, 4, 2, 4, '#F2C94C'],
        [3, 8, 4, 5, '#C83232'],
        [3, 11, 4, 1, '#F2C94C'],
      ]);
      break;

    case 'royal_cape':
      fillRects(ctx, 0, 0, scale, [
        [4, 3, 8, 2, '#FAF6EC'],
        [7, 3, 2, 2, '#F2C94C'],
        [3, 5, 10, 8, '#6B2A9E'],
        [4, 6, 8, 6, '#843CC2'],
        [2, 11, 12, 2, '#FAF6EC'],
      ]);
      break;

    case 'garland':
      fillRects(ctx, 0, 0, scale, [
        [3, 3, 10, 3, '#2D6A35'],
        [2, 6, 3, 5, '#3D8C46'],
        [11, 6, 3, 5, '#3D8C46'],
        [4, 10, 8, 3, '#2D6A35'],
        [4, 4, 2, 2, '#D92B2B'],
        [10, 4, 2, 2, '#D92B2B'],
        [7, 10, 2, 2, '#FF5C5C'],
        [7, 3, 2, 1, '#F2C94C'],
      ]);
      break;

    case 'gold_shoes':
      fillRects(ctx, 0, 0, scale, [
        [3, 3, 3, 7, '#E5AE2B'],
        [10, 3, 3, 7, '#E5AE2B'],
        [4, 10, 8, 3, '#FFE57F'],
        [4, 4, 1, 4, '#FFF8CC'],
        [6, 11, 4, 1, '#C89222'],
      ]);
      break;

    case 'racing_boots':
      fillRects(ctx, 0, 0, scale, [
        [4, 2, 6, 8, '#C83232'],
        [4, 4, 6, 2, '#FAF6EC'],
        [3, 10, 9, 3, '#7D1919'],
        [10, 10, 3, 3, '#5C1212'],
      ]);
      break;

    case 'leg_wraps':
      fillRects(ctx, 0, 0, scale, [
        [5, 2, 6, 12, '#1F7A68'],
        [5, 4, 6, 2, '#F2C94C'],
        [5, 8, 6, 2, '#F2C94C'],
        [5, 12, 6, 1, '#145246'],
      ]);
      break;

    case 'flame_hooves':
      fillRects(ctx, 0, 0, scale, [
        [7, 1, 2, 3, '#FF3B1F'],
        [5, 4, 6, 4, '#FF7B1C'],
        [4, 8, 8, 4, '#FF9E2C'],
        [6, 6, 4, 4, '#FFF275'],
        [4, 12, 8, 2, '#C83232'],
      ]);
      break;
  }
}
