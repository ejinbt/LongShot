// Pixel-art horse sprites (32x24 gallop/stumble/idle) & 24x24 portraits
// Pure programmatic pixel matrices for crisp integer-scaled canvas & portrait rendering

export interface HorsePalette {
  id: number;
  name: string;
  coat: string;
  coatDark: string;
  coatLight: string;
  mane: string;
  marking: string;
  hoof: string;
  saddle: string;
  silk: string;
  silkDark: string;
  skin: string;
  breeches: string;
  boot: string;
  outline: string;
  eye: string;
  dust: string;
  hasBlaze: boolean;
  hasSocks: boolean;
  hasDapples: boolean;
}

export const HORSE_PALETTES: Record<number, HorsePalette> = {
  1: {
    id: 1,
    name: 'Thunderhoof',
    coat: '#8E3B24',
    coatDark: '#5E2414',
    coatLight: '#B5573A',
    mane: '#231713',
    marking: '#F4EFE6',
    hoof: '#1E1A18',
    saddle: '#FBF8EF',
    silk: '#E63946',
    silkDark: '#A8202B',
    skin: '#F0C097',
    breeches: '#F2EDE0',
    boot: '#2B1B12',
    outline: '#1A1614',
    eye: '#14110F',
    dust: '#9A8465',
    hasBlaze: true,
    hasSocks: true,
    hasDapples: false,
  },
  2: {
    id: 2,
    name: 'Mudlark',
    coat: '#8B9398',
    coatDark: '#5D656B',
    coatLight: '#B8C0C4',
    mane: '#3A3F45',
    marking: '#DCE2E5',
    hoof: '#26292B',
    saddle: '#FBF8EF',
    silk: '#457B9D',
    silkDark: '#2B5470',
    skin: '#F0C097',
    breeches: '#F2EDE0',
    boot: '#231F1D',
    outline: '#1A1C1E',
    eye: '#141414',
    dust: '#6B563E',
    hasBlaze: false,
    hasSocks: false,
    hasDapples: true,
  },
  3: {
    id: 3,
    name: 'Biscuit',
    coat: '#C98A42',
    coatDark: '#945E24',
    coatLight: '#E3AA64',
    mane: '#F3E7CC',
    marking: '#FAF5EB',
    hoof: '#362A20',
    saddle: '#FBF8EF',
    silk: '#E9C46A',
    silkDark: '#B89135',
    skin: '#F0C097',
    breeches: '#F2EDE0',
    boot: '#3B2618',
    outline: '#241B12',
    eye: '#14110F',
    dust: '#9A8465',
    hasBlaze: true,
    hasSocks: true,
    hasDapples: false,
  },
  4: {
    id: 4,
    name: 'Lady Zoom',
    coat: '#363232',
    coatDark: '#1F1C1C',
    coatLight: '#544E4E',
    mane: '#141212',
    marking: '#F4EFE6',
    hoof: '#141212',
    saddle: '#FBF8EF',
    silk: '#F4A261',
    silkDark: '#C47335',
    skin: '#F0C097',
    breeches: '#F2EDE0',
    boot: '#1C1612',
    outline: '#0F0D0D',
    eye: '#F4EFE6',
    dust: '#9A8465',
    hasBlaze: true,
    hasSocks: true,
    hasDapples: false,
  },
  5: {
    id: 5,
    name: 'Old Rusty',
    coat: '#A14E33',
    coatDark: '#6E311D',
    coatLight: '#C26C4E',
    mane: '#4A2115',
    marking: '#D8CFC2',
    hoof: '#261E19',
    saddle: '#FBF8EF',
    silk: '#2A9D8F',
    silkDark: '#1B6E64',
    skin: '#F0C097',
    breeches: '#F2EDE0',
    boot: '#2B1B12',
    outline: '#1F1510',
    eye: '#14110F',
    dust: '#9A8465',
    hasBlaze: false,
    hasSocks: false,
    hasDapples: true,
  },
  6: {
    id: 6,
    name: 'Comet Kid',
    coat: '#C79B62',
    coatDark: '#8F6A3B',
    coatLight: '#DFB984',
    mane: '#221C18',
    marking: '#F5EFE6',
    hoof: '#1E1A18',
    saddle: '#FBF8EF',
    silk: '#9B5DE5',
    silkDark: '#6D33B5',
    skin: '#F0C097',
    breeches: '#F2EDE0',
    boot: '#261B14',
    outline: '#1A1614',
    eye: '#14110F',
    dust: '#9A8465',
    hasBlaze: true,
    hasSocks: true,
    hasDapples: false,
  },
};

export type HorseFrameKind = 'idle' | 'gallop' | 'stumble';

// 32 columns x 24 rows per frame
// Legend:
// . = transparent
// B = coat, S = coatDark, H = coatLight, M = mane/tail
// W = marking (socks/blaze), F = hoof, E = eye, O = outline/reins
// Q = saddle pad, J = silk, K = silkDark, P = skin, R = breeches, L = boot, D = dust
export const GALLOP_FRAMES: string[][] = [
  // Frame 0: Airborne Full Extension
  [
    '................................',
    '................KKK.............',
    '...............KKKKKK...........',
    '...............KKPP.....BB......',
    '..............JJJJPP...MMBB.....',
    '.............JJJJJJJ...MMBBEO...',
    '............JJJKKJJJ..MMBBBBBW..',
    '...........JJJJJJLRRO.MMBBBBWW..',
    '..MMMM....QQQQQQLRR..MMBBBB.....',
    '.MMMMMM..BBBBQQQQQBBBBBBB.......',
    'MMMMM...BBBBHHHHHHBBBBBBB.......',
    '.MM....BBBBBBBBBBBBBBBBB........',
    '.......SBBBBBBBBBBBBBBB.........',
    '......SSBBBBBBBSSSSBBB..........',
    '.....SS..SSSSSS....BB.SS........',
    '....SS..............BB..SS......',
    '...SS................BB...SS....',
    '..WW..................WW...WW...',
    '.FF....................FF...FF..',
    '................................',
    '................................',
    '................................',
    '................................',
    '................................',
  ],
  // Frame 1: Front Strike (front hoof touching down, hind sweeping forward)
  [
    '................................',
    '................................',
    '...............KKK..............',
    '..............KKKKKK............',
    '..............KKPP.....BB.......',
    '.............JJJJPP...MMBB......',
    '............JJJJJJJ...MMBBEO....',
    '...........JJJKKJJJ..MMBBBBBW...',
    '..........JJJJJJLRRO.MMBBBBWW...',
    '...MMM...QQQQQQLRR..MMBBBB......',
    '..MMMMM.BBBBQQQQQBBBBBBB........',
    '.MMMM..BBBBHHHHHHBBBBBBB........',
    '.MM...BBBBBBBBBBBBBBBBB.........',
    '......SBBBBBBBBBBBBBBB..........',
    '......SSBBBBBBBSSSSBBB..........',
    '.......SS.SSSS.....BB.SS........',
    '........SS..SS.....BB..SS.......',
    '.........SS..SS....BB...SS......',
    '..........WW..SS...BB....WW.....',
    '..........FF..FF...WW.....FF....',
    '...................WW...........',
    '...................FF...........',
    '................................',
    '................................',
  ],
  // Frame 2: Collected / Tucked Mid-Stride (all 4 legs bunched under barrel)
  [
    '................................',
    '................KKK.............',
    '...............KKKKKK...........',
    '...............KKPP.....BB......',
    '..............JJJJPP...MMBB.....',
    '.............JJJJJJJ...MMBBEO...',
    '............JJJKKJJJ..MMBBBBBW..',
    '...........JJJJJJLRRO.MMBBBBWW..',
    '.MMMM.....QQQQQQLRR..MMBBBB.....',
    'MMMMMM...BBBBQQQQQBBBBBBB.......',
    'MMMM....BBBBHHHHHHBBBBBBB.......',
    '.M.....BBBBBBBBBBBBBBBBB........',
    '.......SBBBBBBBBBBBBBBB.........',
    '.......SSBBBBBBBSSSSBBB.........',
    '........SS.SSSS....BB.SS........',
    '.........SS..SS...BB..SS........',
    '..........SS..BB.WW..SS.........',
    '..........WW..WW.FF.FF..........',
    '..........FF..FF................',
    '................................',
    '................................',
    '................................',
    '................................',
    '................................',
  ],
  // Frame 3: Hind Push-off (hind leg driving off ground, front leg lifting high)
  [
    '................................',
    '................................',
    '...............KKK..............',
    '..............KKKKKK............',
    '..............KKPP......BB......',
    '.............JJJJPP....MMBB.....',
    '............JJJJJJJ....MMBBEO...',
    '...........JJJKKJJJ...MMBBBBBW..',
    '..........JJJJJJLRRO..MMBBBBWW..',
    '..MMM....QQQQQQLRR...MMBBBB.....',
    '.MMMMM..BBBBQQQQQBBBBBBBB.......',
    'MMMM...BBBBHHHHHHBBBBBBBB.......',
    '.MM...BBBBBBBBBBBBBBBBBB........',
    '......SBBBBBBBBBBBBBBBB.........',
    '.....SSBBBBBBBBSSSSBBB..........',
    '....SS...SSSSS.....BBBB.........',
    '...SS.....SS.......SS.WW........',
    '..SS.......SS......SS..FF.......',
    '..WW........WW.....FF...........',
    '..WW........FF..................',
    '..FF............................',
    '................................',
    '................................',
    '................................',
  ],
];

export const IDLE_FRAME: string[] = [
  '................................',
  '................................',
  '..............KKK...............',
  '.............KKKKKK.............',
  '.............KKPP......BB.......',
  '............JJJJPP....MMBB......',
  '...........JJJJJJJ....MMBBEO....',
  '..........JJJKKJJJ...MMBBBBBW...',
  '..........JJJJJJLRRO.MMBBBBWW...',
  '....MM...QQQQQQLRR...MMBBBB.....',
  '...MMM..BBBBQQQQQBBBBBBBB.......',
  '..MMM..BBBBHHHHHHBBBBBBBB.......',
  '..MM...BBBBBBBBBBBBBBBBBB.......',
  '..M....SBBBBBBBBSSSSBBBB........',
  '..M.....BB.SS......BB.SS........',
  '........BB.SS......BB.SS........',
  '........BB.SS......BB.SS........',
  '........BB.SS......BB.SS........',
  '........BB.SS......BB.SS........',
  '........WW.SS......WW.SS........',
  '........WW.FF......WW.FF........',
  '........FF.FF......FF.FF........',
  '................................',
  '................................',
];

export const STUMBLE_FRAME: string[] = [
  '................................',
  '................................',
  '.................KKK............',
  '................KKKKKK..........',
  '................KKPP............',
  '...............JJJJPP...........',
  '..............JJJJJJJ...........',
  '..MMM........JJJKKJJJ...........',
  '.MMMMM......JJJJJJLRR..BB.......',
  'MMMM...BBBBQQQQQQLRR..MMBB......',
  '.MM...BBBBHHHHHQQQBB..MMBBEO....',
  '.....BBBBBBBBBBBBBBB.MMBBBBBW...',
  '.....SBBBBBBBBBBBBBB.MMBBBBWW...',
  '.....SSBBBBBBBSSSSBBBMMBBBB.....',
  '......SS..SS......BBBBB.........',
  '.....SS....SS.......BB.SS.......',
  '....SS......WW.....WW...SS......',
  '....WW......FF.....FF...WW......',
  '...FF...........DDD.....FF.DD...',
  '...............DDDDD......DDD...',
  '................................',
  '................................',
  '................................',
  '................................',
];

// 24x24 Portrait (Detailed bust: head, neck, mane, eye, bridle, and silk corner badge)
export const HORSE_PORTRAIT_GRID: string[] = [
  '........................',
  '........................',
  '...........MM...........',
  '..........MMBB....BB....',
  '.........MMBBBB..BBBB...',
  '........MMBBBBBBBBBBB...',
  '.......MMBBBHHHHBBBBBB..',
  '......MMBBBHHHHHHBBEBB..',
  '.....MMBBBBBBBBBBBBBBB..',
  '....MMBBBBBBBBBBBBBBWW..',
  '...MMBBBBBBBBBBBBBBBWW..',
  '..MMBBBBBBBBSSSSBBBOWW..',
  '..MMBBBBBBBSSSSSSBBOBB..',
  '..MMBBBBBBSSSSSSSSBBBB..',
  '..MMBBBBBBSSSS.OOOOO....',
  '..MMBBBBBBSSS...........',
  '..MMBBBBBBSS............',
  '..MMBBBBBBBS............',
  '..MMBBBBBBBB............',
  '....BBBBBBBB............',
  '....SSSSSSSS............',
  '........................',
  '........................',
  '........................',
];

function resolvePixelColor(char: string, pal: HorsePalette): string | null {
  switch (char) {
    case '.':
      return null;
    case 'B':
      return pal.coat;
    case 'S':
      return pal.coatDark;
    case 'H':
      return pal.coatLight;
    case 'M':
      return pal.mane;
    case 'W':
      return pal.hasBlaze || pal.hasSocks ? pal.marking : pal.coat;
    case 'F':
      return pal.hoof;
    case 'E':
      return pal.eye;
    case 'O':
      return pal.outline;
    case 'Q':
      return pal.saddle;
    case 'J':
      return pal.silk;
    case 'K':
      return pal.silkDark;
    case 'P':
      return pal.skin;
    case 'R':
      return pal.breeches;
    case 'L':
      return pal.boot;
    case 'D':
      return pal.dust;
    default:
      return null;
  }
}

export function drawHorseSprite(
  ctx: CanvasRenderingContext2D,
  horseId: number,
  kind: HorseFrameKind,
  frameIdx: number,
  x: number,
  y: number,
  scale = 2
): void {
  const pal = HORSE_PALETTES[horseId] || HORSE_PALETTES[1];
  let grid: string[];
  if (kind === 'idle') {
    grid = IDLE_FRAME;
  } else if (kind === 'stumble') {
    grid = STUMBLE_FRAME;
  } else {
    grid = GALLOP_FRAMES[frameIdx % GALLOP_FRAMES.length];
  }

  // Subtle ground shadow beneath the horse
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.fillRect(
    Math.round(x + 5 * scale),
    Math.round(y + 21 * scale),
    Math.round(21 * scale),
    Math.round(2 * scale)
  );

  for (let row = 0; row < grid.length; row++) {
    const line = grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.') continue;

      let color = resolvePixelColor(ch, pal);

      // Subtle dapple pattern on coat for dapple/roan horses
      if (pal.hasDapples && ch === 'B' && (row + col) % 5 === 0 && row >= 9 && row <= 13) {
        color = pal.coatLight;
      }

      if (!color) continue;

      ctx.fillStyle = color;
      ctx.fillRect(
        Math.round(x + col * scale),
        Math.round(y + row * scale),
        scale,
        scale
      );
    }
  }

  // Draw crisp lane number on the saddle cloth for color-independent identification
  const padX = Math.round(x + 12 * scale);
  const padY = Math.round(y + 9 * scale);
  ctx.fillStyle = pal.outline;
  ctx.font = `bold ${Math.max(7, Math.round(3.5 * scale))}px monospace`;
  ctx.fillText(String(horseId), padX, padY + Math.round(2.5 * scale));
}

export function renderHorsePortraitToCanvas(
  canvas: HTMLCanvasElement,
  horseId: number,
  scale = 2
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = HORSE_PALETTES[horseId] || HORSE_PALETTES[1];
  canvas.width = 24 * scale;
  canvas.height = 24 * scale;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Vintage framed background
  ctx.fillStyle = '#EFE8D8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Diagonal silk sash in bottom-right corner
  ctx.fillStyle = pal.silk;
  ctx.fillRect(14 * scale, 16 * scale, 10 * scale, 8 * scale);
  ctx.fillStyle = pal.silkDark;
  ctx.fillRect(14 * scale, 16 * scale, 10 * scale, 1 * scale);

  // Draw 24x24 horse portrait
  for (let row = 0; row < HORSE_PORTRAIT_GRID.length; row++) {
    const line = HORSE_PORTRAIT_GRID[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.') continue;

      let color = resolvePixelColor(ch, pal);
      if (pal.hasDapples && ch === 'B' && (row + col) % 4 === 0 && row >= 6 && row <= 15) {
        color = pal.coatLight;
      }
      if (!color) continue;

      ctx.fillStyle = color;
      ctx.fillRect(col * scale, row * scale, scale, scale);
    }
  }

  // Lane number inside silk corner badge
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `bold ${Math.round(5.5 * scale)}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(horseId), 19 * scale, 20.5 * scale);
}
