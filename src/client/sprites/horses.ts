// Handcrafted 16-bit Pixel-Art Thoroughbred Sprites (40x28) & Portraits (32x32)
// 6-frame Muybridge gallop cycle, 2-frame gate idle, 2-frame stumble,
// distinct horse coats, equine markings, and authentic patterned vintage jockey silks.
import {
  drawSpriteAccessories,
  drawPortraitAccessories,
  type HorseOutfit,
} from './accessories.ts';
import { GUEST_HORSES, guestHorseById, guestPalette, type GuestMarking } from './guest-horses.ts';

export type SilkPattern = 'sash' | 'hoops' | 'chevron' | 'diamond' | 'stripes' | 'star';
export type HorseEyeStyle = 'classic' | 'glowing' | 'starry' | 'fierce';

export const EYE_COLOR_PRESETS: readonly { id: string; label: string; hex: string }[] = [
  { id: 'ink', label: 'Classic Ink', hex: '#140F0D' },
  { id: 'crimson', label: 'Crimson', hex: '#FF2638' },
  { id: 'cyan', label: 'Arc Cyan', hex: '#3CE8FF' },
  { id: 'gold', label: 'Gold', hex: '#FFD23F' },
  { id: 'emerald', label: 'Emerald', hex: '#3DDC97' },
  { id: 'violet', label: 'Violet', hex: '#B048D6' },
  { id: 'white', label: 'Ice White', hex: '#FFFFFF' },
  { id: 'amber', label: 'Amber', hex: '#FF8826' },
];

export const BOOT_COLOR_PRESETS: readonly { id: string; label: string; hex: string }[] = [
  { id: 'leather', label: 'Classic Leather', hex: '#261912' },
  { id: 'black', label: 'Jet Black', hex: '#141418' },
  { id: 'crimson', label: 'Crimson', hex: '#B82828' },
  { id: 'gold', label: 'Gold', hex: '#D9A638' },
  { id: 'blue', label: 'Royal Blue', hex: '#2B5DA8' },
  { id: 'white', label: 'White', hex: '#F2F0EA' },
  { id: 'forest', label: 'Forest', hex: '#2E6F40' },
  { id: 'silver', label: 'Silver', hex: '#959DA4' },
];

export const EYE_STYLE_PRESETS: readonly { id: HorseEyeStyle; label: string }[] = [
  { id: 'classic', label: 'Classic' },
  { id: 'glowing', label: 'Glowing' },
  { id: 'starry', label: 'Starry' },
  { id: 'fierce', label: 'Fierce' },
];

export interface HorsePalette {
  id: number;
  name: string;
  coat: string;
  coatDark: string;
  coatLight: string;
  mane: string;
  maneDark: string;
  marking: string;
  hoof: string;
  saddle: string;
  silk: string;
  silkDark: string;
  silkAccent: string;
  silkPattern: SilkPattern;
  skin: string;
  skinDark: string;
  hair: string;
  breeches: string;
  boot: string;
  leather: string;
  brass: string;
  outline: string;
  eye: string;
  eyeGlint: string;
  dust: string;
  hasBlaze: boolean;
  hasSocks: boolean;
  hasDapples: boolean;
  hasRoanMuzzle: boolean;
  isNervous: boolean;
  hasGlowingRedEyes?: boolean;
  eyeStyle?: HorseEyeStyle;
  isUnicorn?: boolean;
  guestMarking?: GuestMarking;
}

export type TrackFitLevel = 'loves' | 'neutral' | 'hates';

export interface HorseTrackFit {
  mud: TrackFitLevel;
  snow: TrackFitLevel;
  night: TrackFitLevel;
}

// Client fallback track-fit profiles for Snow and Night (synced with src/shared/roster.ts)
export const HORSE_TRACK_FIT: Record<number, HorseTrackFit> = {
  1: { mud: 'hates', snow: 'hates', night: 'loves' },
  2: { mud: 'loves', snow: 'loves', night: 'neutral' },
  3: { mud: 'loves', snow: 'loves', night: 'hates' },
  4: { mud: 'neutral', snow: 'neutral', night: 'loves' },
  5: { mud: 'neutral', snow: 'neutral', night: 'loves' },
  6: { mud: 'hates', snow: 'neutral', night: 'neutral' },
};

export const HORSE_PRONOUNS: Record<number, string> = {
  1: 'he/him',
  2: 'she/her',
  3: 'he/him',
  4: 'she/her',
  5: 'he/him',
  6: 'they/them',
};

export const HORSE_BIOS: Record<number, string> = {
  1: 'Explodes out of the gate like a cannonball, then dares the field to catch him before his lungs give out.',
  2: 'Graceful, fearless, and unbothered by rain or snow. She glides right past rivals when the track turns heavy.',
  3: 'A golden-maned sweetheart with serious mud grit, though a loud bell or roaring grandstand can rattle his stride.',
  4: 'Cool as marble under pressure. She reads the pace like a veteran and saves her sharpest kick for the final stretch.',
  5: 'A towering obsidian stallion with piercing crimson eyes. Never tires, never flinches, and owns the track under the lights.',
  6: 'A radiant rose-and-violet unicorn with a prismatic mane. They bring electric speed and starlight flair, though loud noise makes them jumpy.',
};

const UNICORN_MANE_BANDS = [
  ['#FF5CA8', '#C93078'], // Vivid rose pink
  ['#FF9248', '#D1621F'], // Warm coral orange
  ['#FFD93D', '#C9A016'], // Sunbeam gold
  ['#3DDC97', '#1FA66E'], // Emerald mint
  ['#4DA8FF', '#2474CC'], // Sky azure
  ['#A46BFF', '#7238CC'], // Rich royal violet
];

export interface HorseColorOverride {
  coat?: string;
  silk?: string;
  eyeColor?: string;
  eyeStyle?: HorseEyeStyle;
  bootColor?: string;
}

const activeHorseColorOverrides: Record<number, HorseColorOverride> = {};
const activeGuestsByLane = new Map<number, string>();

/** Selects the temporary runner occupying lane six on a guest race card. */
export function setActiveGuestHorse(id: string | null, lane = 6): void {
  if (id && guestHorseById(id)) activeGuestsByLane.set(lane, id);
  else activeGuestsByLane.delete(lane);
}

function parseHexRgb(hex: string | undefined): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.trim();
  const m = /^#([0-9a-fA-F]{6})$/.exec(clean);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return `rgba(255, 38, 56, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): string {
  return rgbToHex(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  );
}

function relativeLum([r, g, b]: [number, number, number]): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Registers the live card's moderator-configured coat, silk, eye, and boot colors for slots 1-6.
 * Missing or default hex values preserve the exact built-in pixel-art palettes.
 */
export function setHorseColorOverrides(
  horses: readonly {
    id: number;
    name?: string;
    coat?: string;
    silk?: string;
    eyeColor?: string;
    eyeStyle?: HorseEyeStyle;
    bootColor?: string;
  }[]
): void {
  activeGuestsByLane.clear();
  for (const k of Object.keys(activeHorseColorOverrides)) {
    delete activeHorseColorOverrides[Number(k)];
  }
  for (const h of horses) {
    const guest = GUEST_HORSES.find(candidate => candidate.name === h.name);
    if (guest) activeGuestsByLane.set(h.id, guest.id);
    if (h.coat || h.silk || h.eyeColor || h.eyeStyle || h.bootColor) {
      activeHorseColorOverrides[h.id] = {
        coat: h.coat,
        silk: h.silk,
        eyeColor: h.eyeColor,
        eyeStyle: h.eyeStyle,
        bootColor: h.bootColor,
      };
    }
  }
}

/**
 * Resolves the effective HorsePalette for a slot, applying dynamic coat, silk, eye, and boot
 * overrides while keeping default horses 1:1 identical when unchanged.
 */
export function resolveHorsePalette(
  horseId: number,
  override?: HorseColorOverride
): HorsePalette {
  const guestId = activeGuestsByLane.get(horseId);
  const guest = guestId ? guestHorseById(guestId) : undefined;
  const base = guest ? guestPalette(guest, HORSE_PALETTES[horseId]) : HORSE_PALETTES[horseId] || HORSE_PALETTES[1];
  const reg = activeHorseColorOverrides[horseId];
  const coatHex = override?.coat ?? reg?.coat;
  const silkHex = override?.silk ?? reg?.silk;
  const eyeHex = override?.eyeColor ?? reg?.eyeColor;
  const eyeStyle = override?.eyeStyle ?? reg?.eyeStyle;
  const bootHex = override?.bootColor ?? reg?.bootColor;

  const coatChanged = Boolean(coatHex && coatHex.trim().toLowerCase() !== base.coat.toLowerCase());
  const silkChanged = Boolean(silkHex && silkHex.trim().toLowerCase() !== base.silk.toLowerCase());
  const eyeColorChanged = Boolean(eyeHex && eyeHex.trim().toLowerCase() !== base.eye.toLowerCase());
  const eyeStyleChanged = Boolean(eyeStyle && eyeStyle !== (base.hasGlowingRedEyes ? 'glowing' : 'classic'));
  const bootChanged = Boolean(bootHex && bootHex.trim().toLowerCase() !== base.boot.toLowerCase());

  if (!coatChanged && !silkChanged && !eyeColorChanged && !eyeStyleChanged && !bootChanged) return base;

  const next: HorsePalette = { ...base };

  // When a moderator customizes Slot 6 (Starlight Prism) with a custom coat or silk,
  // turn off the rainbow unicorn theme so their chosen colors (e.g. from an image) render cleanly like a normal horse.
  if (coatChanged || silkChanged) {
    next.isUnicorn = false;
  }

  if (coatChanged && coatHex) {
    const rgb = parseHexRgb(coatHex);
    if (rgb) {
      const lum = relativeLum(rgb);
      next.coat = coatHex.trim().toUpperCase();
      if (lum < 0.16) {
        next.coatDark = mixRgb(rgb, [0, 0, 0], 0.55);
        next.coatLight = mixRgb(rgb, [160, 170, 200], 0.24);
        next.mane = '#0D0D12';
        next.maneDark = '#050508';
      } else if (lum > 0.8) {
        next.coatDark = mixRgb(rgb, [40, 35, 32], 0.28);
        next.coatLight = mixRgb(rgb, [255, 255, 255], 0.65);
        next.mane = mixRgb(rgb, [45, 40, 38], 0.36);
        next.maneDark = mixRgb(rgb, [28, 24, 22], 0.56);
      } else {
        next.coatDark = mixRgb(rgb, [18, 12, 10], 0.38);
        next.coatLight = mixRgb(rgb, [255, 248, 236], 0.28);
        next.mane = mixRgb(rgb, [16, 12, 10], 0.58);
        next.maneDark = mixRgb(rgb, [10, 8, 6], 0.74);
      }
    }
  }

  if (silkChanged && silkHex) {
    const rgb = parseHexRgb(silkHex);
    if (rgb) {
      const lum = relativeLum(rgb);
      next.silk = silkHex.trim().toUpperCase();
      next.silkDark = lum < 0.18 ? mixRgb(rgb, [0, 0, 0], 0.45) : mixRgb(rgb, [12, 10, 10], 0.34);
      next.silkAccent = lum > 0.72 ? '#1F1B18' : '#FBF7EE';
    }
  }

  if (eyeColorChanged && eyeHex && parseHexRgb(eyeHex)) {
    next.eye = eyeHex.trim().toUpperCase();
  }

  if (eyeStyle) {
    next.eyeStyle = eyeStyle;
    next.hasGlowingRedEyes = false;
  } else if (eyeColorChanged && base.hasGlowingRedEyes) {
    next.eyeStyle = 'glowing';
    next.hasGlowingRedEyes = false;
  }

  if (bootChanged && bootHex && parseHexRgb(bootHex)) {
    const cleanBoot = bootHex.trim().toUpperCase();
    next.boot = cleanBoot;
    next.hoof = cleanBoot;
  }

  return next;
}

export const HORSE_PALETTES: Record<number, HorsePalette> = {
  1: {
    id: 1,
    name: 'Duke Thunder',
    coat: '#943F24',
    coatDark: '#5E2311',
    coatLight: '#C05E3E',
    mane: '#291914',
    maneDark: '#160D0A',
    marking: '#F6F0E4',
    hoof: '#1D1816',
    saddle: '#FBF7EE',
    silk: '#C83232',
    silkDark: '#8C1D1D',
    silkAccent: '#FBF7EE',
    silkPattern: 'sash',
    skin: '#B87648',
    skinDark: '#8A512A',
    hair: '#1A1310',
    breeches: '#F4EFE4',
    boot: '#261912',
    leather: '#3E2414',
    brass: '#E2B448',
    outline: '#1A1310',
    eye: '#140F0D',
    eyeGlint: '#FFFFFF',
    dust: '#B09671',
    hasBlaze: true,
    hasSocks: true,
    hasDapples: false,
    hasRoanMuzzle: false,
    isNervous: false,
  },
  2: {
    id: 2,
    name: 'Bella Rose',
    coat: '#959DA4',
    coatDark: '#636B73',
    coatLight: '#C6CDD3',
    mane: '#42484F',
    maneDark: '#262A2E',
    marking: '#DFE5E9',
    hoof: '#24272B',
    saddle: '#FBF7EE',
    silk: '#3B6E94',
    silkDark: '#234966',
    silkAccent: '#E9C46A',
    silkPattern: 'hoops',
    skin: '#8B5434',
    skinDark: '#61361C',
    hair: '#17110E',
    breeches: '#F4EFE4',
    boot: '#221E1C',
    leather: '#382518',
    brass: '#E2B448',
    outline: '#1A1C1F',
    eye: '#121416',
    eyeGlint: '#FFFFFF',
    dust: '#6D553B',
    hasBlaze: false,
    hasSocks: false,
    hasDapples: true,
    hasRoanMuzzle: false,
    isNervous: false,
  },
  3: {
    id: 3,
    name: 'Sir Biscuit',
    coat: '#CC8D44',
    coatDark: '#945E23',
    coatLight: '#E8B26B',
    mane: '#F6ECD4',
    maneDark: '#CBB993',
    marking: '#FCF7ED',
    hoof: '#33271D',
    saddle: '#FBF7EE',
    silk: '#D9A638',
    silkDark: '#9E731C',
    silkAccent: '#2D5E38',
    silkPattern: 'chevron',
    skin: '#E4B48C',
    skinDark: '#B88961',
    hair: '#1A1718',
    breeches: '#F4EFE4',
    boot: '#382416',
    leather: '#4A2C16',
    brass: '#F0C85A',
    outline: '#211810',
    eye: '#14100C',
    eyeGlint: '#FFFFFF',
    dust: '#B09671',
    hasBlaze: true,
    hasSocks: true,
    hasDapples: false,
    hasRoanMuzzle: false,
    isNervous: true,
  },
  4: {
    id: 4,
    name: 'Lady Zoom',
    coat: '#A65332',
    coatDark: '#6E3119',
    coatLight: '#D17852',
    mane: '#381B11',
    maneDark: '#1F0E08',
    marking: '#F7EFE4',
    hoof: '#1C1614',
    saddle: '#FBF7EE',
    silk: '#E37C34',
    silkDark: '#A85016',
    silkAccent: '#1F1D1B',
    silkPattern: 'diamond',
    skin: '#C98C62',
    skinDark: '#9A623E',
    hair: '#2B1B12',
    breeches: '#F4EFE4',
    boot: '#1C1612',
    leather: '#472816',
    brass: '#E8BC4E',
    outline: '#1B110D',
    eye: '#140F0D',
    eyeGlint: '#FFFFFF',
    dust: '#B09671',
    hasBlaze: true,
    hasSocks: true,
    hasDapples: false,
    hasRoanMuzzle: false,
    isNervous: false,
  },
  5: {
    id: 5,
    name: 'King Midnight',
    coat: '#16161C',
    coatDark: '#0A0A0E',
    coatLight: '#343747',
    mane: '#0D0D12',
    maneDark: '#050508',
    marking: '#2A2C38',
    hoof: '#08080B',
    saddle: '#FBF7EE',
    silk: '#238073',
    silkDark: '#15544B',
    silkAccent: '#F2E8D5',
    silkPattern: 'stripes',
    skin: '#F3C8A8',
    skinDark: '#CCA07E',
    hair: '#5A3A22',
    breeches: '#F4EFE4',
    boot: '#141214',
    leather: '#241816',
    brass: '#E8BC4E',
    outline: '#050507',
    eye: '#F01E2C',
    eyeGlint: '#FFB3BA',
    dust: '#6E665C',
    hasBlaze: false,
    hasSocks: false,
    hasDapples: false,
    hasRoanMuzzle: false,
    isNervous: false,
    hasGlowingRedEyes: true,
  },
  6: {
    id: 6,
    name: 'Starlight Prism',
    coat: '#FCD6EC',
    coatDark: '#CF92E0',
    coatLight: '#FFFFFF',
    mane: '#FF5CA8',
    maneDark: '#A46BFF',
    marking: '#FFFFFF',
    hoof: '#E8BC4E',
    saddle: '#FFF7FC',
    silk: '#B048D6',
    silkDark: '#732499',
    silkAccent: '#FFE478',
    silkPattern: 'star',
    skin: '#5C3522',
    skinDark: '#3B2013',
    hair: '#140E0C',
    breeches: '#FFF7FC',
    boot: '#4B2163',
    leather: '#8C43A8',
    brass: '#F5CA4C',
    outline: '#432054',
    eye: '#7C29A8',
    eyeGlint: '#FFFFFF',
    dust: '#F7C2E6',
    hasBlaze: true,
    hasSocks: true,
    hasDapples: false,
    hasRoanMuzzle: false,
    isNervous: true,
    isUnicorn: true,
  },
};

export type HorseFrameKind = 'idle' | 'gallop' | 'stumble';

export const SPRITE_W = 40;
export const SPRITE_H = 28;

// 40 columns x 28 rows per frame
// Legend:
// . = transparent, O = warm dark outline
// B = coat base, S = coat shadow, H = coat highlight
// M = mane/tail, N = mane/tail shadow
// W = white marking (blaze on head, socks on legs)
// F = hoof, E = eye, G = eye glint / brass bit, T = bridle/reins
// Q = white saddle pad
// J = silk base, K = silk dark, X = silk accent pattern
// P = jockey skin, R = breeches, L = boot, D = dust/mud

export const GALLOP_FRAMES: string[][] = [
  // Frame 0: Full Extension / Flying Gallop (long outstretched neck & legs)
  [
    '........................................',
    '........................................',
    '...................OOOO.................',
    '..................OJJJKO................',
    '.................OJJXKKKO.....OO........',
    '.................OKPPPO......OBHO.......',
    '................OJJXJPO....OMMHBBO......',
    '...............OJJXXJJOO..OMMHHBGEBO....',
    '..............OJJXJJJJPO.OMMHHBBBBWBO...',
    '.....OOOO....OJJJKKJLRRTOOMHHBBBBBBWBO..',
    '...OMMMNNNO..OQQQQQQLRRO.OMHBBBBBTBBWO..',
    '.OMMMNNNNNOOOBBQQQQQBBTOOMHBBBBSSGGOO...',
    'OMMNNO....OBBHHHHHHHHBBBBBHHBBBSOO......',
    '.OO......OBBBBBBBBBBBBBBBBBBBBBO........',
    '.........OSBBBBBBBBBBBBBBBBBBBO.........',
    '........OSSBBBBBBBBBBSSSSBBBBO..........',
    '.......OSSO.OSSSSSSSSO...OBBB.OS........',
    '......OSS.................OBB..OS.......',
    '.....OSS...................OBB..OS......',
    '....OSS.....................OWB..OS.....',
    '...OWW.......................OWW..OF....',
    '..OFF.........................OFF.......',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
  // Frame 1: Front Reach & Ground Strike
  [
    '........................................',
    '........................................',
    '........................................',
    '..................OOOO..................',
    '.................OJJJKO.................',
    '................OJJXKKKO.....OO.........',
    '................OKPPPO......OBHO........',
    '...............OJJXJPO....OMMHBBO.......',
    '..............OJJXXJJOO..OMMHHBGEBO.....',
    '....OOOO.....OJJXJJJJPO.OMMHHBBBBWBO....',
    '..OMMMNNNO..OJJJKKJLRRTOOMHHBBBBBBWBO...',
    '.OMMMNNNNO..OQQQQQQLRRO.OMHBBBBBTBBWO...',
    '.ONNNO...OOBBQQQQQBBTOOMHBBBBSSGGOO.....',
    '..OO....OBBHHHHHHHHBBBBBHHBBBSOO........',
    '.......OBBBBBBBBBBBBBBBBBBBBBO..........',
    '.......OSBBBBBBBBBBBBBBBBBBBO...........',
    '.......OSSBBBBBBBBBBSSSSBBBO............',
    '........OSS..OSSSSSSO...OBB..OS.........',
    '.........OSS...OS.......OBB...OS........',
    '..........OSS...OS......OBB....OS.......',
    '...........OSS...OS.....OBB.....OF......',
    '............OWW...OS....OWW.............',
    '............OFF...OF....OWW.............',
    '........................OFF.............',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
  // Frame 2: Front Support / Mid-Stride (body dipping smoothly)
  [
    '........................................',
    '........................................',
    '........................................',
    '.................OOOO...................',
    '................OJJJKO..................',
    '...............OJJXKKKO.....OO..........',
    '...............OKPPPO......OBHO.........',
    '..............OJJXJPO....OMMHBBO........',
    '.............OJJXXJJOO..OMMHHBGEBO......',
    '....OOOO....OJJXJJJJPO.OMMHHBBBBWBO.....',
    '..OMMMNNNO.OJJJKKJLRRTOOMHHBBBBBBWBO....',
    '.OMMMNNNNO.OQQQQQQLRRO.OMHBBBBBTBBWO....',
    '.ONNNO...OOBBQQQQQBBTOOMHBBBBSSGGOO.....',
    '........OBBHHHHHHHHBBBBBHHBBBSOO........',
    '.......OBBBBBBBBBBBBBBBBBBBBBO..........',
    '.......OSBBBBBBBBBBBBBBBBBBBO...........',
    '.......OSSBBBBBBBBBBSSSSBBBO............',
    '........OSS..OSSSSSSO..OBB.OS...........',
    '.........OSS...OS.....OBB..OS...........',
    '..........OSS...OS....OBB..OS...........',
    '...........OSS...OS...OBB..OS...........',
    '............OWW...OF..OWW..OF...........',
    '............OFF.......OWW...............',
    '......................OFF...............',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
  // Frame 3: Tight Collection / Suspended Tuck (legs crossed underneath)
  [
    '........................................',
    '........................................',
    '..................OOOO..................',
    '.................OJJJKO.................',
    '................OJJXKKKO....OO..........',
    '................OKPPPO.....OBHO.........',
    '...............OJJXJPO...OMMHBBO........',
    '..............OJJXXJJOO.OMMHHBGEBO......',
    '.............OJJXJJJJPOOMMHHBBBBWBO.....',
    '...OOOO.....OJJJKKJLRRTOOMHBBBBBBWBO....',
    '.OMMMNNNO...OQQQQQQLRRO.OMHBBBBBTBBWO...',
    'OMMMNNNNNOOBBQQQQQBBTOOMHBBBBSSGGOO.....',
    '.ONNNO...OBBHHHHHHHHBBBBBHHBBBSOO.......',
    '........OBBBBBBBBBBBBBBBBBBBBBO.........',
    '........OSBBBBBBBBBBBBBBBBBBBO..........',
    '........OSSBBBBBBBBBBSSSSBBBO...........',
    '.........OSS..OSSSSSSO..OBB.OS..........',
    '..........OSS...OS.....OBB.OS...........',
    '...........OSS..OS....OBB.OS............',
    '............OSS.OBB..OWW.OS.............',
    '............OWW.OWW..OFF.OF.............',
    '............OFF.OFF.....................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
  // Frame 4: Hind Strike / Forelegs Folding High
  [
    '........................................',
    '........................................',
    '........................................',
    '..................OOOO..................',
    '.................OJJJKO.................',
    '................OJJXKKKO.....OO.........',
    '................OKPPPO......OBHO........',
    '...............OJJXJPO....OMMHBBO.......',
    '..............OJJXXJJOO..OMMHHBGEBO.....',
    '...OOOO......OJJXJJJJPO.OMMHHBBBBWBO....',
    '.OMMMNNNO...OJJJKKJLRRTOOMHHBBBBBBWBO...',
    'OMMMNNNNO...OQQQQQQLRRO.OMHBBBBBTBBWO...',
    '.ONNNO...OOBBQQQQQBBTOOMHBBBBSSGGOO.....',
    '........OBBHHHHHHHHBBBBBHHBBBSOO........',
    '.......OBBBBBBBBBBBBBBBBBBBBBO..........',
    '.......OSBBBBBBBBBBBBBBBBBBBO...........',
    '......OSSBBBBBBBBBBBSSSSBBBO............',
    '.....OSS...OSSSSSSOO...OBBBB.OS.........',
    '....OSS......OS........OS.OWW.OS........',
    '....OSS......OS........OS..OFF.OF.......',
    '....OSS......OS........OF...............',
    '....OWW......OS.........................',
    '....OWW......OF.........................',
    '....OFF.................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
  // Frame 5: Hind Drive / Power Launch
  [
    '........................................',
    '........................................',
    '........................................',
    '...................OOOO.................',
    '..................OJJJKO................',
    '.................OJJXKKKO.....OO........',
    '.................OKPPPO......OBHO.......',
    '................OJJXJPO....OMMHBBO......',
    '...............OJJXXJJOO..OMMHHBGEBO....',
    '....OOOO......OJJXJJJJPO.OMMHHBBBBWBO...',
    '..OMMMNNNO...OJJJKKJLRRTOOMHHBBBBBBWBO..',
    '.OMMMNNNNO...OQQQQQQLRRO.OMHBBBBBTBBWO..',
    '.ONNNO....OOBBQQQQQBBTOOMHBBBBSSGGOO....',
    '.........OBBHHHHHHHHBBBBBHHBBBSOO.......',
    '........OBBBBBBBBBBBBBBBBBBBBBO.........',
    '.......OSBBBBBBBBBBBBBBBBBBBBO..........',
    '......OSSBBBBBBBBBBBSSSSBBBBO...........',
    '.....OSS...OSSSSSSOO....OBBB.OS.........',
    '....OSS......OS..........OBB..OS........',
    '...OSS........OS..........OBB..OS.......',
    '...OWW.........OS..........OWW..OS......',
    '..OWW..........OF..........OFF..OF......',
    '..OFF...................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
];

export const IDLE_FRAMES: string[][] = [
  // Idle 0: Standing poised in the starting gate
  [
    '........................................',
    '........................................',
    '........................................',
    '.................OOOO...................',
    '................OJJJKO..................',
    '...............OJJXKKKO.....OO..........',
    '...............OKPPPO......OBHO.........',
    '..............OJJXJPO.....OMMHBBO.......',
    '.............OJJXXJJOO...OMMHHBGEBO.....',
    '............OJJXJJJJPO..OMMHHBBBBWBO....',
    '............OJJJKKJLRRTOMMHHBBBBBBWBO...',
    '.......OOO..OQQQQQQLRRO.OMHBBBBBTBBWO...',
    '......OMMNOOBBQQQQQBBTOOMHBBBBSSGGOO....',
    '.....OMMNNOOBBHHHHHHHHBBBBHHBBBSOO......',
    '....OMMNN.OBBBBBBBBBBBBBBBBBBBBO........',
    '....OMMN..OSBBBBBBBBBBBBBBBBBBBO........',
    '....OMN...OSSBBBBBBBBBBSSSSBBBO.........',
    '....ON.....OBB..OS........OBB..OS.......',
    '...........OBB..OS........OBB..OS.......',
    '...........OBB..OS........OBB..OS.......',
    '...........OBB..OS........OBB..OS.......',
    '...........OWW..OS........OWW..OS.......',
    '...........OWW..OF........OWW..OF.......',
    '...........OFF..OF........OFF..OF.......',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
  // Idle 1: Gentle head dip + tail swish + front hoof paw
  [
    '........................................',
    '........................................',
    '........................................',
    '.................OOOO...................',
    '................OJJJKO..................',
    '...............OJJXKKKO.................',
    '...............OKPPPO.......OO..........',
    '..............OJJXJPO......OBHO.........',
    '.............OJJXXJJOO....OMMHBBO.......',
    '............OJJXJJJJPO...OMMHHBGEBO.....',
    '............OJJJKKJLRRTOOMMHHBBBBWBO....',
    '......OOO...OQQQQQQLRRO..OMHBBBBBBWBO...',
    '.....OMMNO.OBBQQQQQBBTO.OMHBBBBBTBBWO...',
    '....OMMNNOOBBHHHHHHHHBBBBHHBBBBSSGGOO...',
    '...OMMNN..OBBBBBBBBBBBBBBBBBBBBSOO......',
    '...OMMN...OSBBBBBBBBBBBBBBBBBBBO........',
    '...OMN....OSSBBBBBBBBBBSSSSBBBO.........',
    '....O......OBB..OS........OBB..OS.......',
    '...........OBB..OS........OBB..OS.......',
    '...........OBB..OS.........OBB..OS......',
    '...........OBB..OS..........OBB..OS.....',
    '...........OWW..OS...........OWW..OS....',
    '...........OWW..OF............OFF..OF...',
    '...........OFF..OF......................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
];

export const STUMBLE_FRAMES: string[][] = [
  // Stumble 0: Head pitched low, front knees buckled, dust/mud burst
  [
    '........................................',
    '........................................',
    '........................................',
    '....................OOOO................',
    '...................OJJJKO...............',
    '..................OJJXKKKO..............',
    '..................OKPPPO................',
    '.................OJJXJPO................',
    '................OJJXXJJOO...............',
    '....OOOO.......OJJXJJJJPO...............',
    '..OMMMNNNO....OJJJKKJLRR.....OO.........',
    '.OMMMNNNNOOOBBQQQQQQLRRO....OBHO........',
    '.ONNNO...OBBHHHHHHHHQQBBTOOMMHBBO.......',
    '........OBBBBBBBBBBBBBBBBOOMMHHBGEBO....',
    '.......OSBBBBBBBBBBBBBBBBOOMMHHBBBBWBO..',
    '.......OSSBBBBBBBBSSSSBBBBOMHBBBBBBWBO..',
    '........OSS..OS........OBBBHBBBBBTBBWO..',
    '.......OSS....OS........OBBBBBBBSSGGOO..',
    '......OSS......OS.......OBB..OS.........',
    '......OWW.......OWW....OWW....OS........',
    '.....OFF........OFF....OFF....OF...DD...',
    '...................DDD..........DDDDDD..',
    '..................DDDDD........DDDDDDDD.',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
  // Stumble 1: Recovery lunge
  [
    '........................................',
    '........................................',
    '........................................',
    '...................OOOO.................',
    '..................OJJJKO................',
    '.................OJJXKKKO...............',
    '.................OKPPPO......OO.........',
    '................OJJXJPO.....OBHO........',
    '...............OJJXXJJOO..OMMHBBO.......',
    '...OOOO.......OJJXJJJJPO.OMMHHBGEBO.....',
    '.OMMMNNNO....OJJJKKJLRRTOOMHHBBBBWBO....',
    'OMMMNNNNO..OBBQQQQQQLRRO.OMHBBBBBBWBO...',
    '.ONNNO....OBBHHHHHHHHQQBBOMHBBBBBTBBWO..',
    '.........OBBBBBBBBBBBBBBBBBBBBBSSGGOO...',
    '........OSBBBBBBBBBBBBBBBBBBBBSOO.......',
    '........OSSBBBBBBBBSSSSBBBBBBBO.........',
    '.......OSS....OS........OBB..OS.........',
    '......OSS......OS......OBB....OS........',
    '.....OWW........OS....OWW......OS.......',
    '.....OFF........OF....OFF......OF..DD...',
    '.....................DDD..........DDDD..',
    '....................DDDDD...............',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
  ],
];

// 32x32 Noble Thoroughbred Profile Portrait (long angled equine nose, sculpted jaw,
// clean throatlatch, layered flowing mane, expressive eye, leather bridle & brass bit)
export const HORSE_PORTRAIT_GRID: string[] = [
  '................................',
  '................................',
  '.............OO...OO............',
  '............OBO..OBBO...........',
  '...........OBHO..OBHBO..........',
  '..........OMBHBBOOBHHBO.........',
  '.........OMMHHBBBBBHBBBO........',
  '........OMMMHHHBBBBBBBBO........',
  '.......OMMNMMHHHBBBBBBBBBO......',
  '......OMMNNMMHHBBBHHBBBBWBO.....',
  '.....OMMMNNMMHBBBBHBGEEBBWBO....',
  '....OMMMMNNMMHBBBBHBBEEBBWWBO...',
  '....OMMMMNNMMBBBBBBBBBBBBWWBBO..',
  '...OMMMMNNNMMBBBBBBBBBBBBBBWWBO.',
  '...OMMMNNNMMBBBBBBBBBBTTBBBBWWBO',
  '..OMMMMNNMMBBBBBBBBBBTTBBBBBWWBO',
  '..OMMMNNNMMBBBBBBBBBTTBBBBBBBWBO',
  '..OMMMNNMMBBBBBBBBBTTBBBBBBBOBBO',
  '..OMMMNNMMBBBBBBBTTTBBBBBBBBBBBO',
  '..OMMMNMMBBBBBBBTTBBBSSSSBTTBBBO',
  '..OMMMNMMBBBBBBBTBBBSSSSSGGBBBBO',
  '..OMMMNMMBBBBBBTBBBBSSSSSGGSSOO.',
  '..OMMMNMMBBBBBTBBBBSSSSSSOOOO...',
  '..OMMMNMMBBBBBBBBBBSSSSO........',
  '...OMMNMMBBBBBBBBBBSSSO.........',
  '...OMMNMMBBBBBBBBBBBBO..........',
  '....OMNMMBBBBBBBBBBBBO..........',
  '....OMNMMBBBBBBBBBBBBO..........',
  '.....ONMMBBBBBBBBBBBBO..........',
  '......OMMBBBBBBBBBBBBO..........',
  '.......OOBBBBBBBBBBBBO..........',
  '................................',
];

function resolvePixelColor(
  char: string,
  pal: HorsePalette,
  row: number,
  col: number,
  isPortrait: boolean
): string | null {
  switch (char) {
    case '.':
      return null;
    case 'O':
      return pal.outline;
    case 'B': {
      if (pal.guestMarking) {
        const marking = guestCoatPixel(pal, row, col, isPortrait);
        if (marking) return marking;
      }
      if (pal.hasDapples) {
        const inDappleZone = isPortrait ? row >= 14 && row <= 29 : row >= 11 && row <= 16;
        if (inDappleZone && ((row * 3 + col * 5) % 11 === 0 || (row + col) % 7 === 0)) {
          return pal.coatLight;
        }
      }
      if (pal.hasRoanMuzzle && isPortrait && col >= 25 && row >= 17 && row <= 21) {
        if ((row + col) % 2 === 0) return pal.marking;
      }
      return pal.coat;
    }
    case 'S':
      return pal.coatDark;
    case 'H':
      return pal.coatLight;
    case 'M': {
      if (pal.isUnicorn) {
        const band = isPortrait
          ? Math.floor((row + col * 0.45) / 2.6) % UNICORN_MANE_BANDS.length
          : (row + col) % UNICORN_MANE_BANDS.length;
        return UNICORN_MANE_BANDS[(band + UNICORN_MANE_BANDS.length) % UNICORN_MANE_BANDS.length][0];
      }
      return pal.mane;
    }
    case 'N': {
      if (pal.isUnicorn) {
        const band = isPortrait
          ? Math.floor((row + col * 0.45) / 2.6) % UNICORN_MANE_BANDS.length
          : (row + col) % UNICORN_MANE_BANDS.length;
        return UNICORN_MANE_BANDS[(band + UNICORN_MANE_BANDS.length) % UNICORN_MANE_BANDS.length][1];
      }
      return pal.maneDark;
    }
    case 'W': {
      const isHeadArea = isPortrait || row <= 15;
      if (isHeadArea) {
        return pal.hasBlaze ? pal.marking : pal.coatLight;
      }
      return pal.hasSocks ? pal.marking : pal.coatDark;
    }
    case 'F':
      return pal.hoof;
    case 'E':
      return pal.eye;
    case 'G': {
      if (isPortrait) {
        if (row >= 18) return pal.brass;
        return pal.eyeGlint;
      }
      if (row >= 10) return pal.brass;
      return pal.eyeGlint;
    }
    case 'T':
      return pal.leather;
    case 'Q':
      return pal.saddle;
    case 'J':
      return pal.silk;
    case 'K':
      return pal.silkDark;
    case 'X':
      return pal.silkAccent;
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

function guestCoatPixel(pal: HorsePalette, row: number, col: number, portrait: boolean): string | null {
  const body = portrait ? row >= 19 && row <= 28 && col <= 20 : row >= 12 && row <= 16 && col >= 9 && col <= 27;
  const face = portrait ? row >= 7 && row <= 16 && col >= 19 : row >= 7 && row <= 12 && col >= 29;
  switch (pal.guestMarking) {
    case 'wide-blaze': return face && col % 3 !== 0 ? pal.marking : null;
    case 'roan': return body && (row + col * 3) % 4 === 0 ? pal.coatLight : null;
    case 'dorsal': return body && row === (portrait ? 19 : 12) ? pal.coatDark : null;
    case 'pinto': return body && (col <= (portrait ? 12 : 18) || (col >= (portrait ? 16 : 22) && row % 3 !== 0)) ? pal.marking : null;
    case 'grey': return face && row % 3 === 0 ? pal.coatLight : null;
    case 'flame': return face && (row + col) % 4 === 0 ? pal.marking : null;
    case 'buckskin': return body && row === (portrait ? 21 : 13) ? pal.coatLight : null;
    case 'leopard': return body && ((col * 3 + row * 5) % 13 < 3) ? pal.marking : null;
    case 'flaxen': return face && row % 4 === 0 ? pal.coatLight : null;
    case 'dun': return body && (row === (portrait ? 20 : 12) || col === (portrait ? 9 : 18)) ? pal.coatDark : null;
    case 'dapple': return body && ((col * 5 + row * 3) % 11 < 3) ? pal.coatLight : null;
    case 'frost': return body && ((col + row * 2) % 9 === 0) ? pal.coatLight : null;
    default: return null;
  }
}

// 3x5 ultra-crisp pixel digits (1..6) for native pixel rendering
const TINY_DIGITS: Record<number, string[]> = {
  1: ['010', '110', '010', '010', '111'],
  2: ['110', '001', '010', '100', '111'],
  3: ['110', '001', '010', '001', '110'],
  4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '110', '001', '110'],
  6: ['011', '100', '110', '101', '010'],
};

export function drawTinyDigit(
  ctx: CanvasRenderingContext2D,
  digit: number,
  x: number,
  y: number,
  color: string,
  pixelSize = 1
): void {
  const glyph = TINY_DIGITS[digit];
  if (!glyph) return;
  ctx.fillStyle = color;
  for (let r = 0; r < glyph.length; r++) {
    for (let c = 0; c < glyph[r].length; c++) {
      if (glyph[r][c] === '1') {
        ctx.fillRect(Math.round(x + c * pixelSize), Math.round(y + r * pixelSize), pixelSize, pixelSize);
      }
    }
  }
}

export function drawHorseSprite(
  ctx: CanvasRenderingContext2D,
  horseId: number,
  kind: HorseFrameKind,
  frameIdx: number,
  x: number,
  y: number,
  scale = 1,
  options?: { showShadow?: boolean; showNumber?: boolean; outfit?: HorseOutfit }
): void {
  const pal = resolveHorsePalette(horseId);
  let grid: string[];

  if (kind === 'idle') {
    grid = IDLE_FRAMES[frameIdx % IDLE_FRAMES.length];
  } else if (kind === 'stumble') {
    grid = STUMBLE_FRAMES[frameIdx % STUMBLE_FRAMES.length];
  } else {
    grid = GALLOP_FRAMES[frameIdx % GALLOP_FRAMES.length];
  }

  const showShadow = options?.showShadow ?? true;
  if (showShadow) {
    const shadowY = Math.round(y + 23 * scale);
    ctx.fillStyle = 'rgba(18, 12, 8, 0.30)';
    ctx.fillRect(Math.round(x + 8 * scale), shadowY, Math.round(23 * scale), Math.round(2 * scale));
    ctx.fillStyle = 'rgba(18, 12, 8, 0.16)';
    ctx.fillRect(Math.round(x + 6 * scale), shadowY + Math.round(scale * 0.5), Math.round(27 * scale), Math.round(scale));
  }

  let eyeRow = -1;
  let eyeCol = -1;
  let jockeyFaceRow = -1;
  let jockeyFaceCol = -1;

  for (let row = 0; row < grid.length; row++) {
    const line = grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.') continue;
      if (ch === 'E') {
        eyeRow = row;
        eyeCol = col;
      }
      if (ch === 'P' && jockeyFaceRow < 0) {
        jockeyFaceRow = row;
        jockeyFaceCol = col;
      }

      const color = resolvePixelColor(ch, pal, row, col, false);
      if (!color) continue;

      ctx.fillStyle = color;
      ctx.fillRect(
        Math.round(x + col * scale),
        Math.round(y + row * scale),
        Math.ceil(scale),
        Math.ceil(scale)
      );
    }
  }

  // Sharpen racecourse jockey readability: peaked helmet visor, racing goggles glint, and shaded face
  if (jockeyFaceRow >= 0 && jockeyFaceCol >= 0) {
    const px = (dc: number) => Math.round(x + (jockeyFaceCol + dc) * scale);
    const py = (dr: number) => Math.round(y + (jockeyFaceRow + dr) * scale);
    const sz = Math.ceil(scale);

    // Helmet visor brim jutting 1px forward above the brow
    ctx.fillStyle = pal.outline;
    ctx.fillRect(px(2), py(-1), sz * 2, sz);
    // Crisp white-tinted racing goggles glint on the helmet front
    ctx.fillStyle = '#E8F6FF';
    ctx.fillRect(px(1), py(-1), sz, sz);
    // Clear shaded rider face + neck profile
    ctx.fillStyle = pal.skin;
    ctx.fillRect(px(0), py(0), sz * 3, sz);
    ctx.fillStyle = pal.skinDark;
    ctx.fillRect(px(0), py(0), sz, sz);
    // Tiny dark eye on the rider's face
    ctx.fillStyle = '#181412';
    ctx.fillRect(px(2), py(0), sz, sz);
  }

  // Custom Eye Styles (Glowing / Starry / Fierce) + default King Midnight glowing crimson eye
  const activeEyeStyle: HorseEyeStyle | undefined = pal.eyeStyle ?? (pal.hasGlowingRedEyes ? 'glowing' : undefined);
  if (activeEyeStyle && activeEyeStyle !== 'classic' && eyeRow >= 0 && eyeCol >= 0) {
    const ex = Math.round(x + eyeCol * scale);
    const ey = Math.round(y + eyeRow * scale);
    const eyeHex = pal.hasGlowingRedEyes ? '#FF2638' : pal.eye;
    if (activeEyeStyle === 'glowing') {
      ctx.fillStyle = hexToRgba(eyeHex, 0.36);
      ctx.fillRect(ex - Math.ceil(scale), ey - Math.ceil(scale), Math.ceil(scale * 3), Math.ceil(scale * 3));
      ctx.fillStyle = eyeHex;
      ctx.fillRect(ex, ey, Math.ceil(scale), Math.ceil(scale));
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(ex - Math.round(scale * 0.5), ey, Math.max(1, Math.floor(scale * 0.7)), Math.max(1, Math.floor(scale * 0.7)));
    } else if (activeEyeStyle === 'starry') {
      ctx.fillStyle = eyeHex;
      ctx.fillRect(ex, ey, Math.ceil(scale), Math.ceil(scale));
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(ex, ey - Math.ceil(scale), Math.max(1, Math.floor(scale * 0.7)), Math.max(1, Math.floor(scale * 0.7)));
      ctx.fillRect(ex + Math.ceil(scale), ey, Math.max(1, Math.floor(scale * 0.6)), Math.max(1, Math.floor(scale * 0.6)));
    } else if (activeEyeStyle === 'fierce') {
      ctx.fillStyle = '#140F0D';
      ctx.fillRect(ex - Math.ceil(scale), ey - Math.ceil(scale), Math.ceil(scale * 3), Math.max(1, Math.ceil(scale * 0.85)));
      ctx.fillStyle = eyeHex;
      ctx.fillRect(ex, ey, Math.ceil(scale), Math.ceil(scale));
      ctx.fillStyle = hexToRgba(eyeHex, 0.45);
      ctx.fillRect(ex + Math.ceil(scale), ey, Math.max(1, Math.floor(scale * 0.8)), Math.ceil(scale));
    }
  }

  // Unicorn: gleaming angled golden-iridescent horn rising gracefully from forehead
  if (pal.isUnicorn && eyeRow >= 0 && eyeCol >= 0) {
    const hx = eyeCol + 1;
    const hy = eyeRow - 2;
    const hornPixels: Array<[number, number, string]> = [
      [hx, hy, '#E6B43C'],
      [hx + 1, hy - 1, '#FFF5C2'],
      [hx + 2, hy - 2, '#F7CA4D'],
      [hx + 3, hy - 3, '#FFFCE8'],
      [hx + 4, hy - 4, '#FFB6E4'],
    ];
    for (const [cx, cy, colHex] of hornPixels) {
      ctx.fillStyle = colHex;
      ctx.fillRect(Math.round(x + cx * scale), Math.round(y + cy * scale), Math.ceil(scale), Math.ceil(scale));
    }
    // Delicate starlight glint near horn tip
    ctx.fillStyle = 'rgba(255, 244, 194, 0.55)';
    ctx.fillRect(Math.round(x + (hx + 4) * scale), Math.round(y + (hy - 5) * scale), Math.ceil(scale), Math.ceil(scale));
  }

  // Crisp pixel lane number right on the white saddle cloth
  if (options?.showNumber !== false) {
    const numX = Math.round(x + 15 * scale);
    const numY = Math.round(y + 10 * scale);
    drawTinyDigit(ctx, horseId, numX, numY, pal.outline, Math.max(1, Math.round(scale * 0.6)));
  }

  // Optional Stable Shop pixel-art accessories (head, face/neck, legs/hooves)
  if (options?.outfit) {
    drawSpriteAccessories(ctx, options.outfit, x, y, scale, {
      grid,
      eyeRow,
      eyeCol,
      frameIdx,
      isUnicorn: pal.isUnicorn,
    });
  }
}

export function renderHorsePortraitToCanvas(
  canvas: HTMLCanvasElement,
  horseId: number,
  scale = 2,
  outfit?: HorseOutfit
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = resolveHorsePalette(horseId);
  canvas.width = 32 * scale;
  canvas.height = 32 * scale;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Vintage racing program backdrop (dreamy soft rose-lavender tint for Unicorn)
  if (pal.isUnicorn) {
    ctx.fillStyle = '#F9EAF5';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#EED6EE';
    ctx.fillRect(0, 22 * scale, canvas.width, 10 * scale);
    ctx.fillStyle = '#DFBAE6';
    ctx.fillRect(0, 22 * scale, canvas.width, scale);
  } else {
    ctx.fillStyle = '#EDE5D3';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#DFD5BF';
    ctx.fillRect(0, 22 * scale, canvas.width, 10 * scale);
    ctx.fillStyle = '#D4C8AE';
    ctx.fillRect(0, 22 * scale, canvas.width, scale);
  }

  // Draw 32x32 thoroughbred portrait
  for (let row = 0; row < HORSE_PORTRAIT_GRID.length; row++) {
    const line = HORSE_PORTRAIT_GRID[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.') continue;
      const color = resolvePixelColor(ch, pal, row, col, true);
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(col * scale, row * scale, scale, scale);
    }
  }

  // Custom Eye Styles (Glowing / Starry / Fierce) + default King Midnight glowing crimson eye
  const portraitEyeStyle: HorseEyeStyle | undefined =
    pal.eyeStyle ?? (pal.hasGlowingRedEyes ? 'glowing' : undefined);
  if (portraitEyeStyle === 'glowing') {
    const eyeHex = pal.hasGlowingRedEyes ? '#E61726' : pal.eye;
    ctx.fillStyle = hexToRgba(eyeHex, 0.34);
    ctx.fillRect(19 * scale, 9 * scale, 4 * scale, 4 * scale);
    ctx.fillStyle = eyeHex;
    ctx.fillRect(20 * scale, 10 * scale, 2 * scale, 2 * scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(19 * scale, 10 * scale, scale, scale);
  } else if (portraitEyeStyle === 'starry') {
    ctx.fillStyle = pal.eye;
    ctx.fillRect(20 * scale, 10 * scale, 2 * scale, 2 * scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(19 * scale, 10 * scale, scale, scale);
    ctx.fillRect(21 * scale, 11 * scale, scale, scale);
    ctx.fillStyle = hexToRgba(pal.eye, 0.45);
    ctx.fillRect(20 * scale, 8 * scale, scale, scale);
  } else if (portraitEyeStyle === 'fierce') {
    // Angled heroic dark brow ridge + intense iris
    ctx.fillStyle = '#140F0D';
    ctx.fillRect(19 * scale, 9 * scale, 3 * scale, scale);
    ctx.fillRect(21 * scale, 10 * scale, scale, scale);
    ctx.fillStyle = pal.eye;
    ctx.fillRect(20 * scale, 10 * scale, 2 * scale, 2 * scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(20 * scale, 10 * scale, scale, scale);
  } else if (pal.isNervous && !pal.isUnicorn) {
    // Nervous horses get a subtle wide-eyed sclera pixel
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(21 * scale, 11 * scale, scale, scale);
  }

  // Unicorn: sculpted rose-gold & violet spiral horn + luminous eyelash eye + blush + starlight sparkles
  if (pal.isUnicorn) {
    // Expressive violet-magenta eye with graceful eyelash accent & bright catchlight
    ctx.fillStyle = '#432054';
    ctx.fillRect(19 * scale, 9 * scale, 3 * scale, scale);
    ctx.fillRect(18 * scale, 9 * scale, scale, scale);
    ctx.fillStyle = '#8C2FC2';
    ctx.fillRect(20 * scale, 10 * scale, 2 * scale, 2 * scale);
    ctx.fillStyle = '#E09BFF';
    ctx.fillRect(21 * scale, 11 * scale, scale, scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(19 * scale, 10 * scale, scale, scale);

    // Delicate rose-pink cheek blush
    ctx.fillStyle = '#FF9CD0';
    ctx.fillRect(22 * scale, 13 * scale, 2 * scale, scale);

    // Sculpted spiral rose-gold & violet-tipped horn rising from forehead
    const portraitHorn: Array<[number, number, string]> = [
      [21, 7, '#B8629E'], [22, 7, '#FF9AD5'], [23, 7, '#FFF7CC'],
      [22, 6, '#C97B2E'], [23, 6, '#FFE07D'], [24, 6, '#FFFFFF'],
      [23, 5, '#D466B8'], [24, 5, '#FFB3E4'], [25, 5, '#FFFCE8'],
      [24, 4, '#C98A2E'], [25, 4, '#FFE169'], [26, 4, '#FFFFFF'],
      [25, 3, '#B566E6'], [26, 3, '#FF9AD5'], [27, 3, '#FFFCE8'],
      [26, 2, '#FFE169'], [27, 2, '#FFFFFF'],
      [27, 1, '#FFFFFF'], [28, 1, '#FF8AD4'],
    ];
    for (const [cx, cy, colHex] of portraitHorn) {
      ctx.fillStyle = colHex;
      ctx.fillRect(cx * scale, cy * scale, scale, scale);
    }

    // Soft pastel 4-point starlight sparkles framing the portrait
    const sparkles: Array<[number, number, string]> = [
      [5, 4, '#FFE169'],
      [29, 7, '#FF6EC7'],
      [3, 18, '#72BAFF'],
    ];
    for (const [sx, sy, colHex] of sparkles) {
      ctx.fillStyle = colHex;
      ctx.fillRect(sx * scale, (sy - 1) * scale, scale, 3 * scale);
      ctx.fillRect((sx - 1) * scale, sy * scale, 3 * scale, scale);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(sx * scale, sy * scale, scale, scale);
    }
  }

  // Patterned Silk Corner Shield (bottom-right)
  const bx = 20 * scale;
  const by = 20 * scale;
  const bw = 11 * scale;
  const bh = 11 * scale;

  ctx.fillStyle = pal.outline;
  ctx.fillRect(bx - scale, by - scale, bw + 2 * scale, bh + 2 * scale);

  ctx.fillStyle = pal.silk;
  ctx.fillRect(bx, by, bw, bh);

  ctx.fillStyle = pal.silkAccent;
  if (pal.silkPattern === 'sash') {
    for (let i = 0; i < 11; i++) {
      ctx.fillRect(bx + i * scale, by + i * scale, scale, scale);
      if (i + 1 < 11) ctx.fillRect(bx + (i + 1) * scale, by + i * scale, scale, scale);
    }
  } else if (pal.silkPattern === 'hoops') {
    ctx.fillRect(bx, by + 2 * scale, bw, 2 * scale);
    ctx.fillRect(bx, by + 7 * scale, bw, 2 * scale);
  } else if (pal.silkPattern === 'stripes') {
    ctx.fillRect(bx + 2 * scale, by, 2 * scale, bh);
    ctx.fillRect(bx + 7 * scale, by, 2 * scale, bh);
  } else if (pal.silkPattern === 'chevron') {
    ctx.fillRect(bx, by + 2 * scale, bw, 2 * scale);
    ctx.fillRect(bx + 2 * scale, by + 4 * scale, 7 * scale, 2 * scale);
  } else if (pal.silkPattern === 'diamond') {
    ctx.fillRect(bx + 4 * scale, by + 1 * scale, 3 * scale, 9 * scale);
    ctx.fillRect(bx + 1 * scale, by + 4 * scale, 9 * scale, 3 * scale);
  } else if (pal.silkPattern === 'star') {
    ctx.fillRect(bx + 5 * scale, by + 1 * scale, scale, 9 * scale);
    ctx.fillRect(bx + 1 * scale, by + 5 * scale, 9 * scale, scale);
  }

  ctx.fillStyle = 'rgba(22, 18, 14, 0.80)';
  ctx.fillRect(bx + 3 * scale, by + 2 * scale, 5 * scale, 7 * scale);
  drawTinyDigit(ctx, horseId, bx + 4 * scale, by + 3 * scale, '#FFFFFF', scale);

  // Optional Stable Shop pixel-art accessories on portrait
  if (outfit) {
    drawPortraitAccessories(ctx, outfit, scale, pal.isUnicorn);
  }
}

// 16x16 Handcrafted Pixel-Art Jockey Portrait (helmet with visor, white-rimmed goggles,
// natural shaded face & hair, white turtleneck collar, and matching patterned jockey silks)
const JOCKEY_PORTRAIT_GRID: string[] = [
  '................',
  '.....OOOOOO.....',
  '....OJJXXJJO....',
  '...OJJJJXXJKO...',
  '...OOVVOVVOKO...',
  '...OOKKKKKOOOO..',
  '...OHPPPPPPPO...',
  '...OHPPPEPPPO...',
  '....OAPPPPPO....',
  '.....OAPPPO.....',
  '....OOQOOQOO....',
  '...OJJQQQQJJO...',
  '..OJJXJJJJXJJO..',
  '..OJJXXJJXXJJO..',
  '..OKJXXJJXXJKO..',
  '................',
];

/** Render a ballot candidate with the same portrait art used on its race card. */
export function renderGuestPortraitToCanvas(canvas: HTMLCanvasElement, guestId: string, scale = 2): void {
  if (!guestHorseById(guestId)) return;
  const previous = activeGuestsByLane.get(6) ?? null;
  setActiveGuestHorse(guestId);
  try {
    renderHorsePortraitToCanvas(canvas, 6, scale);
  } finally {
    setActiveGuestHorse(previous);
  }
}

export function renderJockeyPortraitToCanvas(
  canvas: HTMLCanvasElement,
  horseId: number,
  scale = 3
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = resolveHorsePalette(horseId);
  canvas.width = 16 * scale;
  canvas.height = 16 * scale;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Soft warm vintage backdrop
  ctx.fillStyle = pal.isUnicorn ? '#F7EAF4' : '#EDE5D3';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = pal.isUnicorn ? '#E9D2EB' : '#DFD5BF';
  ctx.fillRect(0, 11 * scale, canvas.width, 5 * scale);

  for (let row = 0; row < JOCKEY_PORTRAIT_GRID.length; row++) {
    const line = JOCKEY_PORTRAIT_GRID[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.') continue;

      let color: string | null = null;
      switch (ch) {
        case 'O':
          color = '#1B1613';
          break;
        case 'J':
          color = pal.silk;
          break;
        case 'K':
          color = pal.silkDark;
          break;
        case 'X':
          color = pal.silkAccent;
          break;
        case 'V':
          color = '#E8F6FF'; // Racing goggles lens
          break;
        case 'P':
          color = pal.skin;
          break;
        case 'A':
          color = pal.skinDark;
          break;
        case 'H':
          color = pal.hair;
          break;
        case 'E':
          color = '#16110E';
          break;
        case 'Q':
          color = '#FAF6EC'; // White racing turtleneck collar
          break;
      }

      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(col * scale, row * scale, scale, scale);
      }
    }
  }

  // Subtle rainbow silk stripe on Starlight Prism's rider jacket
  if (pal.isUnicorn) {
    const prism = ['#E40303', '#FF8C00', '#FFED00', '#008026', '#24408E', '#732982'];
    for (let i = 0; i < prism.length; i++) {
      ctx.fillStyle = prism[i];
      ctx.fillRect((5 + i) * scale, 13 * scale, scale, scale);
    }
  }
}
