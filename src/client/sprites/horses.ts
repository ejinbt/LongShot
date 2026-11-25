// Handcrafted 16-bit Pixel-Art Thoroughbred Sprites (40x28) & Portraits (32x32)
// 6-frame Muybridge gallop cycle, 2-frame gate idle, 2-frame stumble,
// distinct horse coats, equine markings, and authentic patterned vintage jockey silks.

export type SilkPattern = 'sash' | 'hoops' | 'chevron' | 'diamond' | 'stripes' | 'star';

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
}

export const HORSE_PALETTES: Record<number, HorsePalette> = {
  1: {
    id: 1,
    name: 'Thunderhoof',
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
    skin: '#EFC097',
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
    name: 'Mudlark',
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
    skin: '#EFC097',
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
    name: 'Biscuit',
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
    skin: '#EFC097',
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
    coat: '#373942',
    coatDark: '#1E2028',
    coatLight: '#595E6D',
    mane: '#191A20',
    maneDark: '#0F1014',
    marking: '#F5EFE6',
    hoof: '#141418',
    saddle: '#FBF7EE',
    silk: '#E37C34',
    silkDark: '#A85016',
    silkAccent: '#1F1D1B',
    silkPattern: 'diamond',
    skin: '#EFC097',
    breeches: '#F4EFE4',
    boot: '#1C1612',
    leather: '#472816',
    brass: '#E8BC4E',
    outline: '#0E0E12',
    eye: '#101014',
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
    name: 'Old Rusty',
    coat: '#A85336',
    coatDark: '#70321E',
    coatLight: '#CC7758',
    mane: '#4F2417',
    maneDark: '#2E130B',
    marking: '#DDD4C5',
    hoof: '#261D18',
    saddle: '#FBF7EE',
    silk: '#238073',
    silkDark: '#15544B',
    silkAccent: '#F2E8D5',
    silkPattern: 'stripes',
    skin: '#EFC097',
    breeches: '#F4EFE4',
    boot: '#2B1B12',
    leather: '#3E2212',
    brass: '#E2B448',
    outline: '#1F140F',
    eye: '#140F0D',
    eyeGlint: '#FFFFFF',
    dust: '#B09671',
    hasBlaze: false,
    hasSocks: false,
    hasDapples: true,
    hasRoanMuzzle: true,
    isNervous: false,
  },
  6: {
    id: 6,
    name: 'Comet Kid',
    coat: '#CFA367',
    coatDark: '#946C3B',
    coatLight: '#E8C28B',
    mane: '#261E19',
    maneDark: '#140F0C',
    marking: '#F7F1E6',
    hoof: '#1D1816',
    saddle: '#FBF7EE',
    silk: '#7D4AC4',
    silkDark: '#51298C',
    silkAccent: '#F7F1E6',
    silkPattern: 'star',
    skin: '#EFC097',
    breeches: '#F4EFE4',
    boot: '#241A13',
    leather: '#3E2414',
    brass: '#E8BC4E',
    outline: '#1C1510',
    eye: '#140F0D',
    eyeGlint: '#FFFFFF',
    dust: '#B09671',
    hasBlaze: true,
    hasSocks: false,
    hasDapples: false,
    hasRoanMuzzle: false,
    isNervous: true,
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
    case 'M':
      return pal.mane;
    case 'N':
      return pal.maneDark;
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
  options?: { showShadow?: boolean; showNumber?: boolean }
): void {
  const pal = HORSE_PALETTES[horseId] || HORSE_PALETTES[1];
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

  for (let row = 0; row < grid.length; row++) {
    const line = grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.') continue;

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

  // Crisp pixel lane number right on the white saddle cloth
  if (options?.showNumber !== false) {
    const numX = Math.round(x + 15 * scale);
    const numY = Math.round(y + 10 * scale);
    drawTinyDigit(ctx, horseId, numX, numY, pal.outline, Math.max(1, Math.round(scale * 0.6)));
  }
}

export function renderHorsePortraitToCanvas(
  canvas: HTMLCanvasElement,
  horseId: number,
  scale = 2
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = HORSE_PALETTES[horseId] || HORSE_PALETTES[1];
  canvas.width = 32 * scale;
  canvas.height = 32 * scale;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Vintage racing program cream backdrop with subtle turf horizon
  ctx.fillStyle = '#EDE5D3';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#DFD5BF';
  ctx.fillRect(0, 22 * scale, canvas.width, 10 * scale);
  ctx.fillStyle = '#D4C8AE';
  ctx.fillRect(0, 22 * scale, canvas.width, scale);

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

  // Nervous horses get a subtle wide-eyed sclera pixel
  if (pal.isNervous) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(21 * scale, 11 * scale, scale, scale);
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
}
