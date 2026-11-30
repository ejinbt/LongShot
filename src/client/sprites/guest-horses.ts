import type { HorsePalette, SilkPattern } from './horses.ts';

export type GuestMarking = 'wide-blaze' | 'roan' | 'dorsal' | 'pinto' | 'grey' | 'flame' | 'buckskin' | 'leopard' | 'flaxen' | 'dun' | 'dapple' | 'frost';

export interface GuestHorse {
  id: string;
  name: string;
  pronouns: string;
  bio: string;
  speed: 1 | 2 | 3 | 4 | 5;
  stamina: 1 | 2 | 3 | 4 | 5;
  mud: 'loves' | 'neutral' | 'hates';
  snow: 'loves' | 'neutral' | 'hates';
  night: 'loves' | 'neutral' | 'hates';
  nerves: 'calm' | 'nervous';
  marking: GuestMarking;
  coat: string;
  shade: string;
  light: string;
  mane: string;
  maneShade: string;
  markings: string;
  silk: string;
  silkShade: string;
  accent: string;
  pattern: SilkPattern;
  skin: string;
  skinShade: string;
}

// Guest IDs are permanent identities. Lane six is only their temporary race position.
const GUEST_HORSE_DESIGNS: readonly GuestHorse[] = [
  { id: 'sunday-fanfare', name: 'Sunday Fanfare', pronouns: 'she/her', bio: 'A fearless front-runner who comes alive when the grandstand roars.', speed: 4, stamina: 3, mud: 'neutral', snow: 'hates', night: 'loves', nerves: 'calm', marking: 'wide-blaze', coat: '#713927', shade: '#45231B', light: '#A65C3D', mane: '#201717', maneShade: '#100E10', markings: '#FFF2D6', silk: '#245AB4', silkShade: '#173D7A', accent: '#F7F1E6', pattern: 'chevron', skin: '#593420', skinShade: '#392014' },
  { id: 'mr-overtime', name: 'Mr. Overtime', pronouns: 'he/him', bio: 'Keeps finding another gear in the final furlong, especially on a heavy track.', speed: 3, stamina: 5, mud: 'loves', snow: 'neutral', night: 'neutral', nerves: 'calm', marking: 'roan', coat: '#68788C', shade: '#414D60', light: '#A8B9C5', mane: '#29333E', maneShade: '#172029', markings: '#F5EFE2', silk: '#E4792E', silkShade: '#A94617', accent: '#FFF1D2', pattern: 'hoops', skin: '#51331F', skinShade: '#321F17' },
  { id: 'lucky-persimmon', name: 'Lucky Persimmon', pronouns: 'she/her', bio: 'Patient at the gate and stubborn through the last stretch.', speed: 2, stamina: 5, mud: 'neutral', snow: 'loves', night: 'neutral', nerves: 'calm', marking: 'dorsal', coat: '#C49A57', shade: '#856137', light: '#E6C386', mane: '#302019', maneShade: '#170F0D', markings: '#F8E5BF', silk: '#E86A26', silkShade: '#9E401D', accent: '#FFF4DA', pattern: 'diamond', skin: '#D1A175', skinShade: '#976843' },
  { id: 'kite-runner', name: 'Kite Runner', pronouns: 'he/him', bio: 'A daring sprinter who takes the rail when the field hesitates.', speed: 5, stamina: 2, mud: 'hates', snow: 'hates', night: 'loves', nerves: 'nervous', marking: 'pinto', coat: '#292B2F', shade: '#15171B', light: '#5D646B', mane: '#17191D', maneShade: '#0B0C10', markings: '#FCF8E9', silk: '#226BCB', silkShade: '#15458B', accent: '#F7EEDC', pattern: 'sash', skin: '#A66F4C', skinShade: '#71462F' },
  { id: 'paper-lantern', name: 'Paper Lantern', pronouns: 'they/them', bio: 'Floats through winter races and saves their strongest stride for the turn.', speed: 3, stamina: 4, mud: 'neutral', snow: 'loves', night: 'neutral', nerves: 'calm', marking: 'grey', coat: '#B8B8AF', shade: '#777C7B', light: '#ECEBE0', mane: '#59616A', maneShade: '#31383F', markings: '#FEF7E9', silk: '#8A314B', silkShade: '#5F2037', accent: '#F28A47', pattern: 'star', skin: '#D0A07A', skinShade: '#936B4E' },
  { id: 'miss-matchstick', name: 'Miss Matchstick', pronouns: 'she/her', bio: 'All spark off the line, with a kick that can upset the favourites.', speed: 5, stamina: 2, mud: 'neutral', snow: 'hates', night: 'neutral', nerves: 'nervous', marking: 'flame', coat: '#B55230', shade: '#76311E', light: '#E57D4D', mane: '#271511', maneShade: '#110B0A', markings: '#FFF0D8', silk: '#713F91', silkShade: '#47245F', accent: '#FFD344', pattern: 'sash', skin: '#AE734F', skinShade: '#78482E' },
  { id: 'pocket-rocket', name: 'Pocket Rocket', pronouns: 'he/him', bio: 'Small, quick, and impossible to ignore when the gates spring open.', speed: 5, stamina: 1, mud: 'hates', snow: 'neutral', night: 'neutral', nerves: 'nervous', marking: 'buckskin', coat: '#C5A16B', shade: '#816342', light: '#E7C99A', mane: '#26231F', maneShade: '#12110F', markings: '#EFE1C7', silk: '#A7D832', silkShade: '#648A1E', accent: '#1D2220', pattern: 'stripes', skin: '#986A4D', skinShade: '#64412F' },
  { id: 'marble-riot', name: 'Marble Riot', pronouns: 'they/them', bio: 'A spotted troublemaker who gets braver when the track turns messy.', speed: 3, stamina: 3, mud: 'loves', snow: 'neutral', night: 'neutral', nerves: 'nervous', marking: 'leopard', coat: '#E0D7C2', shade: '#9A958A', light: '#FFF4DE', mane: '#2D3031', maneShade: '#171A1B', markings: '#343438', silk: '#C83238', silkShade: '#8A202A', accent: '#242329', pattern: 'hoops', skin: '#765038', skinShade: '#4D3023' },
  { id: 'velvet-relay', name: 'Velvet Relay', pronouns: 'she/her', bio: 'A smooth stayer who can carry her speed well past the final bend.', speed: 3, stamina: 5, mud: 'neutral', snow: 'neutral', night: 'loves', nerves: 'calm', marking: 'flaxen', coat: '#5D3028', shade: '#361D1D', light: '#8A4B39', mane: '#F1D6A4', maneShade: '#BFA572', markings: '#FFF3DA', silk: '#444592', silkShade: '#282B68', accent: '#E5BD52', pattern: 'hoops', skin: '#9F6A48', skinShade: '#68422D' },
  { id: 'captain-sidewind', name: 'Captain Sidewind', pronouns: 'he/him', bio: 'Steady on dry ground and hard to shake once he finds a rhythm.', speed: 4, stamina: 4, mud: 'hates', snow: 'neutral', night: 'neutral', nerves: 'calm', marking: 'dun', coat: '#BC9B67', shade: '#806740', light: '#DFC293', mane: '#342A21', maneShade: '#1B1612', markings: '#E8D6B4', silk: '#36714D', silkShade: '#244A34', accent: '#F5EBD3', pattern: 'sash', skin: '#B98158', skinShade: '#82563D' },
  { id: 'juniper-jinx', name: 'Juniper Jinx', pronouns: 'she/they', bio: 'A winter specialist who makes late runs look effortless.', speed: 2, stamina: 4, mud: 'loves', snow: 'loves', night: 'hates', nerves: 'calm', marking: 'dapple', coat: '#83898E', shade: '#545B61', light: '#C1C9C8', mane: '#34393D', maneShade: '#1C2023', markings: '#EBE9DF', silk: '#A95335', silkShade: '#713822', accent: '#F3DEC1', pattern: 'diamond', skin: '#E0B495', skinShade: '#AA7A60' },
  { id: 'cloud-receipt', name: 'Cloud Receipt', pronouns: 'he/him', bio: 'An unflappable grey who stays close and waits for rivals to tire.', speed: 2, stamina: 5, mud: 'neutral', snow: 'loves', night: 'hates', nerves: 'calm', marking: 'frost', coat: '#E6DCD2', shade: '#A59D9F', light: '#FFF9ED', mane: '#B7A9A4', maneShade: '#80777B', markings: '#FDF6E7', silk: '#74BFB2', silkShade: '#398A80', accent: '#30323A', pattern: 'chevron', skin: '#E8BB95', skinShade: '#AC8165' },
];

// Strong coat colors are deliberate: at race size, the horse itself must identify
// the runner before its tiny jockey silks become readable.
const GUEST_COLORWAYS: Record<string, Pick<GuestHorse, 'coat' | 'shade' | 'light' | 'mane' | 'maneShade' | 'markings' | 'silk' | 'silkShade' | 'accent'>> = {
  'sunday-fanfare': { coat: '#6D2055', shade: '#421337', light: '#A44380', mane: '#230D24', maneShade: '#100A16', markings: '#FFF1D2', silk: '#FFD05B', silkShade: '#B2832D', accent: '#243B77' },
  'mr-overtime': { coat: '#356B9D', shade: '#214361', light: '#76AAD0', mane: '#1D2939', maneShade: '#101723', markings: '#D8F1F3', silk: '#F79A38', silkShade: '#A75A1D', accent: '#FCF4D8' },
  'lucky-persimmon': { coat: '#ED842D', shade: '#A75020', light: '#FFC06C', mane: '#432018', maneShade: '#21100D', markings: '#FFF0CA', silk: '#195E64', silkShade: '#123D44', accent: '#FFF0D2' },
  'kite-runner': { coat: '#252A35', shade: '#11141F', light: '#666B7A', mane: '#171822', maneShade: '#0B0C13', markings: '#FFFAE9', silk: '#E4492E', silkShade: '#942C25', accent: '#F8EDCB' },
  'paper-lantern': { coat: '#A47CC7', shade: '#684889', light: '#D6B2EB', mane: '#443251', maneShade: '#241C30', markings: '#F7E9FF', silk: '#EBC656', silkShade: '#A08027', accent: '#583D73' },
  'miss-matchstick': { coat: '#DC3B3F', shade: '#922433', light: '#FF7770', mane: '#431722', maneShade: '#1D0D17', markings: '#FFE5BA', silk: '#54B6A4', silkShade: '#2D736B', accent: '#1A3839' },
  'pocket-rocket': { coat: '#E8CB55', shade: '#9F852F', light: '#FFF295', mane: '#3B311C', maneShade: '#211A13', markings: '#FFF8DD', silk: '#4F43A1', silkShade: '#302962', accent: '#F4E7C0' },
  'marble-riot': { coat: '#FAF4DF', shade: '#BDB4A7', light: '#FFFDF2', mane: '#36303B', maneShade: '#1D1A24', markings: '#32313B', silk: '#CE4F91', silkShade: '#842F63', accent: '#FCE7A5' },
  'velvet-relay': { coat: '#9A355A', shade: '#5E203E', light: '#C9708E', mane: '#F3C989', maneShade: '#B48B5D', markings: '#FFF1D4', silk: '#53B5D5', silkShade: '#287890', accent: '#173342' },
  'captain-sidewind': { coat: '#428A56', shade: '#28583C', light: '#77BD79', mane: '#243D2C', maneShade: '#14261D', markings: '#E7EFCB', silk: '#E5AB57', silkShade: '#97682E', accent: '#234537' },
  'juniper-jinx': { coat: '#35A6A9', shade: '#216B78', light: '#7CDBD2', mane: '#254153', maneShade: '#152B38', markings: '#E6FFFF', silk: '#A54964', silkShade: '#652C49', accent: '#FCE5D4' },
  'cloud-receipt': { coat: '#ECA7B5', shade: '#A96D89', light: '#FFD9DA', mane: '#745378', maneShade: '#452F4E', markings: '#FFF2E2', silk: '#2C526A', silkShade: '#193447', accent: '#F9E9CE' },
};

export const GUEST_HORSES: readonly GuestHorse[] = GUEST_HORSE_DESIGNS.map(horse => ({ ...horse, ...GUEST_COLORWAYS[horse.id] }));

export const guestHorseById = (id: string): GuestHorse | undefined => GUEST_HORSES.find(horse => horse.id === id);

export function guestPalette(horse: GuestHorse, base: HorsePalette): HorsePalette {
  return {
    ...base,
    id: base.id,
    name: horse.name,
    coat: horse.coat,
    coatDark: horse.shade,
    coatLight: horse.light,
    mane: horse.mane,
    maneDark: horse.maneShade,
    marking: horse.markings,
    silk: horse.silk,
    silkDark: horse.silkShade,
    silkAccent: horse.accent,
    silkPattern: horse.pattern,
    skin: horse.skin,
    skinDark: horse.skinShade,
    hair: horse.mane,
    hoof: horse.maneShade,
    boot: horse.maneShade,
    outline: horse.maneShade,
    hasBlaze: ['wide-blaze', 'pinto', 'flame', 'flaxen'].includes(horse.marking),
    hasSocks: ['wide-blaze', 'pinto', 'flaxen', 'dapple'].includes(horse.marking),
    hasDapples: horse.marking === 'dapple',
    hasRoanMuzzle: horse.marking === 'roan',
    isNervous: horse.nerves === 'nervous',
    isUnicorn: false,
    hasGlowingRedEyes: false,
    eye: '#1B1715',
    eyeStyle: 'classic',
    guestMarking: horse.marking,
  };
}
