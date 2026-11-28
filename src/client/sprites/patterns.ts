// Bespoke Mid-Century / Jockey-Silk Geometric SVG Pattern Accents
// Crisp, lightweight inline SVG patterns inspired by vintage equestrian silks & Royal Ascot programs

import { HORSE_PALETTES, resolveHorsePalette } from './horses.js';

function toSvgDataUri(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}")`;
}

// Signature geometric equestrian ribbon (top edge of app & splash card)
// Combines horseshoe half-arcs, racing stripes, harlequin diamonds, and starbursts
export function getSignatureRibbonCss(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="10" viewBox="0 0 120 10">
    <rect width="120" height="10" fill="#FAF6EC"/>
    <rect x="0" y="0" width="16" height="10" fill="#A63423"/>
    <path d="M0 10 A8 8 0 0 1 16 10 Z" fill="#FAF6EC"/>
    <rect x="16" y="0" width="4" height="10" fill="#1E2A3A"/>
    <rect x="20" y="0" width="4" height="10" fill="#FAF6EC"/>
    <rect x="24" y="0" width="4" height="10" fill="#1E2A3A"/>
    <rect x="28" y="0" width="20" height="10" fill="#2D5939"/>
    <polygon points="38,1 45,5 38,9 31,5" fill="#D9A638"/>
    <rect x="48" y="0" width="16" height="10" fill="#D9A638"/>
    <path d="M48 0 A8 8 0 0 0 64 0 Z" fill="#A63423"/>
    <rect x="64" y="0" width="16" height="10" fill="#1E2A3A"/>
    <circle cx="72" cy="5" r="3" fill="#FAF6EC"/>
    <circle cx="72" cy="5" r="1.2" fill="#A63423"/>
    <rect x="80" y="0" width="20" height="10" fill="#FAF6EC"/>
    <polygon points="80,0 90,0 85,10 75,10" fill="#2D5939"/>
    <polygon points="90,0 100,0 95,10 85,10" fill="#A63423"/>
    <rect x="100" y="0" width="20" height="10" fill="#3B6E94"/>
    <path d="M100 10 A10 10 0 0 1 120 10 Z" fill="#D9A638"/>
  </svg>`;
  return toSvgDataUri(svg);
}

// Per-horse geometric jockey-silk pattern strip for the top of each horse card
export function getHorseSilkStripCss(horseId: number): string {
  const basePal = HORSE_PALETTES[horseId] || HORSE_PALETTES[1];
  const pal = resolveHorsePalette(horseId);
  const isCustomSilk = pal.silk.toLowerCase() !== basePal.silk.toLowerCase();
  let svg = '';

  switch (pal.silkPattern) {
    case 'sash':
      // Bold crimson & cream diagonal sash
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="8" viewBox="0 0 24 8">
        <rect width="24" height="8" fill="${pal.silk}"/>
        <polygon points="0,8 8,0 14,0 6,8" fill="${pal.silkAccent}"/>
        <polygon points="14,0 16,0 8,8 6,8" fill="${pal.silkDark}"/>
      </svg>`;
      break;
    case 'hoops':
      // Steel-blue & gold racing hoops with arc accent
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="8" viewBox="0 0 32 8">
        <rect width="32" height="8" fill="${pal.silk}"/>
        <rect x="0" y="2" width="32" height="2" fill="${pal.silkAccent}"/>
        <rect x="0" y="6" width="32" height="2" fill="${pal.silkDark}"/>
        <circle cx="16" cy="4" r="2.2" fill="${pal.silkAccent}"/>
      </svg>`;
      break;
    case 'chevron':
      // Ochre gold & forest-green chevrons
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="8" viewBox="0 0 20 8">
        <rect width="20" height="8" fill="${pal.silk}"/>
        <polygon points="0,8 10,1 20,8 15,8 10,4.5 5,8" fill="${pal.silkAccent}"/>
      </svg>`;
      break;
    case 'diamond':
      // Burnt-orange & ink harlequin diamonds
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="8" viewBox="0 0 16 8">
        <rect width="16" height="8" fill="${pal.silk}"/>
        <polygon points="8,0 14,4 8,8 2,4" fill="${pal.silkAccent}"/>
        <polygon points="8,2 11,4 8,6 5,4" fill="${pal.silk}"/>
      </svg>`;
      break;
    case 'stripes':
      // Turf-teal & cream vertical stripes
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="8" viewBox="0 0 16 8">
        <rect width="16" height="8" fill="${pal.silk}"/>
        <rect x="4" y="0" width="4" height="8" fill="${pal.silkAccent}"/>
        <rect x="12" y="0" width="2" height="8" fill="${pal.silkDark}"/>
      </svg>`;
      break;
    case 'star':
      if (pal.isUnicorn && !isCustomSilk) {
        // Handcrafted 6-band rainbow prism silk ribbon with subtle starlight diamond accents
        svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="12" viewBox="0 0 48 12">
          <rect x="0" y="0" width="48" height="2" fill="#E40303"/>
          <rect x="0" y="2" width="48" height="2" fill="#FF8C00"/>
          <rect x="0" y="4" width="48" height="2" fill="#FFED00"/>
          <rect x="0" y="6" width="48" height="2" fill="#008026"/>
          <rect x="0" y="8" width="48" height="2" fill="#24408E"/>
          <rect x="0" y="10" width="48" height="2" fill="#732982"/>
          <polygon points="12,1 13.5,4.5 17,6 13.5,7.5 12,11 10.5,7.5 7,6 10.5,4.5" fill="rgba(255,255,255,0.62)"/>
          <polygon points="36,2 37,5 40,6 37,7 36,10 35,7 32,6 35,5" fill="rgba(255,255,255,0.48)"/>
        </svg>`;
      } else {
        // Plum-violet & ivory geometric starbursts
        svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="8" viewBox="0 0 24 8">
          <rect width="24" height="8" fill="${pal.silk}"/>
          <polygon points="12,0.5 13.5,3 16,4 13.5,5 12,7.5 10.5,5 8,4 10.5,3" fill="${pal.silkAccent}"/>
          <circle cx="2" cy="4" r="1.5" fill="${pal.silkDark}"/>
          <circle cx="22" cy="4" r="1.5" fill="${pal.silkDark}"/>
        </svg>`;
      }
      break;
  }

  return toSvgDataUri(svg);
}

// Vertical geometric checkered & arc pattern for the left stub edge of a locked Race Ticket
export function getTicketStubCss(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="24" viewBox="0 0 12 24">
    <rect width="12" height="24" fill="#1E1B16"/>
    <rect x="0" y="0" width="6" height="6" fill="#FAF6EC"/>
    <rect x="6" y="6" width="6" height="6" fill="#FAF6EC"/>
    <rect x="0" y="12" width="12" height="12" fill="#A63423"/>
    <path d="M0 18 A6 6 0 0 1 12 18 Z" fill="#D9A638"/>
  </svg>`;
  return toSvgDataUri(svg);
}

// Crisp mid-century geometric starburst rosette SVG with fluttering silk ribbons for the Winner's Card
export function getWinnerRosetteSvg(silkColor: string, accentColor: string): string {
  return `<svg viewBox="0 0 40 52" width="38" height="48" class="rosette-svg" aria-hidden="true">
    <g class="rosette-ribbon-left">
      <polygon points="11,26 19,26 15,50 11,45 6,49" fill="${silkColor}" stroke="#1E1B16" stroke-width="1.5" stroke-linejoin="round"/>
      <line x1="13" y1="28" x2="11" y2="44" stroke="${accentColor}" stroke-width="1.6"/>
    </g>
    <g class="rosette-ribbon-right">
      <polygon points="21,26 29,26 34,49 29,45 25,50" fill="${silkColor}" stroke="#1E1B16" stroke-width="1.5" stroke-linejoin="round"/>
      <line x1="27" y1="28" x2="29" y2="44" stroke="${accentColor}" stroke-width="1.6"/>
    </g>
    <g class="rosette-medallion">
      <polygon points="20,2 23,9 30,5 28,12 36,13 30,19 36,25 28,26 30,33 23,29 20,36 17,29 10,33 12,26 4,25 10,19 4,13 12,12 10,5 17,9" fill="${silkColor}" stroke="#1E1B16" stroke-width="1.5"/>
      <circle cx="20" cy="19" r="9" fill="${accentColor}" stroke="#1E1B16" stroke-width="1.5"/>
      <circle cx="20" cy="19" r="4" fill="#1E1B16"/>
    </g>
  </svg>`;
}

// Mid-century equestrian geometric wallpaper tile for subtle low-opacity background texture
export function getBackgroundPatternCss(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <!-- Top row: racing stripes, horseshoe arc, harlequin diamond, starburst -->
    <rect x="0" y="0" width="6" height="40" fill="#1E2A3A"/>
    <rect x="10" y="0" width="6" height="40" fill="#A63423"/>
    <rect x="20" y="0" width="6" height="40" fill="#1E2A3A"/>
    <path d="M30 40 A15 15 0 0 1 60 40 Z" fill="#A63423"/>
    <path d="M38 40 A7 7 0 0 1 52 40 Z" fill="#D9A638"/>
    <polygon points="75,4 88,20 75,36 62,20" fill="#2D5939"/>
    <polygon points="75,12 81,20 75,28 69,20" fill="#D9A638"/>
    <rect x="92" y="0" width="28" height="40" fill="#3B6E94"/>
    <circle cx="106" cy="20" r="9" fill="#FAF6EC"/>
    <circle cx="106" cy="20" r="4" fill="#A63423"/>
    <!-- Middle row: inverted arcs, chevron, split capsule -->
    <path d="M0 44 A18 18 0 0 0 36 44 Z" fill="#D9A638"/>
    <path d="M8 44 A10 10 0 0 0 28 44 Z" fill="#1E2A3A"/>
    <rect x="40" y="44" width="18" height="34" rx="9" fill="#2D5939"/>
    <circle cx="49" cy="61" r="4" fill="#FAF6EC"/>
    <polygon points="62,78 78,44 94,78 86,78 78,60 70,78" fill="#A63423"/>
    <rect x="98" y="44" width="6" height="34" fill="#D9A638"/>
    <rect x="108" y="44" width="6" height="34" fill="#1E2A3A"/>
    <!-- Bottom row: starburst, stepped diamonds, stripes -->
    <polygon points="20,82 23,93 34,90 26,99 34,108 23,105 20,116 17,105 6,108 14,99 6,90 17,93" fill="#A63423"/>
    <circle cx="20" cy="99" r="3.5" fill="#FAF6EC"/>
    <rect x="40" y="84" width="32" height="32" fill="#1E2A3A"/>
    <path d="M40 116 A16 16 0 0 1 72 116 Z" fill="#D9A638"/>
    <polygon points="96,84 114,100 96,116 78,100" fill="#3B6E94"/>
    <circle cx="96" cy="100" r="5" fill="#FAF6EC"/>
  </svg>`;
  return toSvgDataUri(svg);
}
