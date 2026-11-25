// Handcrafted 16-bit Pixel-Art Racecourse World Renderer (440x240 native pixel space)
// Features: Parallax sky/clouds/rain, countryside hills, vintage Ascot-style grandstand,
// animated spectators (quiet vs loud wave), tote clock tower, opening starting gates,
// 6-lane textured dry/muddy track with puddles, furlong poles, hoof particle system,
// checkered finish wire, and bottom progress radar bar.

import type { Horse, RaceCard } from '../../shared/types.js';
import { drawHorseSprite, drawTinyDigit, HORSE_PALETTES, type HorseFrameKind } from './horses.js';

export const CANVAS_W = 440;
export const CANVAS_H = 240;

const TRACK_TOP = 88;
const LANE_H = 23; // 6 lanes * 23 = 138px (Y = 88..226)
const START_WORLD_X = 56;
const RUN_WORLD_DIST = 1580; // Smooth ~5.7px/tick camera rush
const FINISH_WORLD_X = START_WORLD_X + RUN_WORLD_DIST;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  gravity: number;
}

interface Spectator {
  x: number;
  row: number; // 0 = back, 1 = mid, 2 = front
  coat: string;
  coatDark: string;
  hat: string;
  hatStyle: 0 | 1 | 2; // 0 = wide derby brim, 1 = flat cap/boater, 2 = hair/no hat
  skin: string;
  phase: number;
  hasProgram: boolean;
}

interface Puddle {
  x: number;
  lane: number;
  yOff: number;
  w: number;
  h: number;
}

interface TurfSpeck {
  x: number;
  y: number;
  w: number;
  dark: boolean;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class RaceTrackRenderer {
  private conditions: RaceCard['conditions'];
  private horses: Horse[];
  private day: number;
  private tipHorseId: number | null = null;

  private spectators: Spectator[] = [];
  private puddles: Puddle[] = [];
  private specks: TurfSpeck[] = [];
  private particles: Particle[] = [];
  private cameraX = 0;
  private finishBurstFired = false;

  constructor(horses: Horse[], conditions: RaceCard['conditions'], day = 1) {
    this.horses = horses;
    this.conditions = conditions;
    this.day = day;
    this.generateWorldDetails();
  }

  public setTipHorse(horseId: number | null) {
    this.tipHorseId = horseId;
  }

  public resetCamera() {
    this.cameraX = 0;
    this.particles = [];
    this.finishBurstFired = false;
  }

  private generateWorldDetails() {
    const rand = seededRand(20261200 + this.day * 37);

    // 1. Spectators packed into 3 tiered grandstand rows across scrolling width
    const coats = [
      ['#7A614B', '#544131'],
      ['#2E4259', '#1D2B3B'],
      ['#8F302B', '#611D19'],
      ['#C49435', '#8C661D'],
      ['#366144', '#22402C'],
      ['#E6DEC8', '#B8AF98'],
      ['#5E456B', '#3E2C47'],
      ['#B85D3B', '#803C23'],
    ];
    const hats = ['#F2E8D0', '#382B22', '#A83624', '#2C4257', '#C9A449', '#5A4A3C'];
    const skins = ['#F2C59E', '#E3AE82', '#C68B59', '#8D5B3C'];

    const isLoud = this.conditions.crowd === 'loud';
    const density = isLoud ? 0.92 : 0.52;

    this.spectators = [];
    // Grandstand layer scrolls at 0.55x so total needed span is ~1400px
    for (let row = 0; row < 3; row++) {
      const step = 9;
      for (let sx = 6; sx < 1420; sx += step) {
        if (rand() > density) continue;
        // Leave narrow gaps at wrought-iron pillars every 88px
        if (sx % 88 < 5 || sx % 88 > 83) continue;

        const [coat, coatDark] = coats[Math.floor(rand() * coats.length)];
        this.spectators.push({
          x: sx + Math.floor(rand() * 3) - 1,
          row,
          coat,
          coatDark,
          hat: hats[Math.floor(rand() * hats.length)],
          hatStyle: Math.floor(rand() * 3) as 0 | 1 | 2,
          skin: skins[Math.floor(rand() * skins.length)],
          phase: rand() * Math.PI * 2,
          hasProgram: rand() < (isLoud ? 0.45 : 0.2),
        });
      }
    }

    // 2. Mud puddles & dry dirt specks across the entire 1800px track
    this.puddles = [];
    for (let i = 0; i < 42; i++) {
      this.puddles.push({
        x: START_WORLD_X + 60 + Math.floor(rand() * (RUN_WORLD_DIST - 80)),
        lane: Math.floor(rand() * 6),
        yOff: 5 + Math.floor(rand() * 11),
        w: 14 + Math.floor(rand() * 18),
        h: 4 + Math.floor(rand() * 4),
      });
    }

    this.specks = [];
    for (let i = 0; i < 240; i++) {
      this.specks.push({
        x: Math.floor(rand() * (FINISH_WORLD_X + 260)),
        y: TRACK_TOP + 3 + Math.floor(rand() * (LANE_H * 6 - 6)),
        w: 2 + Math.floor(rand() * 5),
        dark: rand() > 0.45,
      });
    }
  }

  private spawnHoofParticles(worldX: number, worldY: number, isStumble: boolean) {
    const isMuddy = this.conditions.track === 'muddy';
    const count = isStumble ? 7 : 2;

    for (let i = 0; i < count; i++) {
      const colors = isMuddy
        ? ['#3D2B1A', '#4F3823', '#8CA3B0']
        : ['#D9BC8E', '#C4A170', '#8F6B43'];
      const color = colors[Math.floor(Math.random() * colors.length)];

      this.particles.push({
        x: worldX + (isStumble ? 12 + Math.random() * 16 : 6 + Math.random() * 10),
        y: worldY + 21 + Math.random() * 3,
        vx: -1.1 - Math.random() * (isStumble ? 2.4 : 1.4),
        vy: -0.9 - Math.random() * (isStumble ? 2.2 : 1.2),
        life: 0,
        maxLife: isStumble ? 14 + Math.floor(Math.random() * 8) : 9 + Math.floor(Math.random() * 6),
        color,
        size: isStumble && Math.random() > 0.5 ? 2 : 1,
        gravity: 0.14,
      });
    }
  }

  private spawnFinishConfetti(winnerId: number) {
    const pal = HORSE_PALETTES[winnerId] || HORSE_PALETTES[1];
    const colors = [pal.silk, pal.silkAccent, '#E9C46A', '#FAF6EC', '#C83232'];
    for (let i = 0; i < 36; i++) {
      this.particles.push({
        x: FINISH_WORLD_X - 8 + Math.random() * 20,
        y: TRACK_TOP - 8 + Math.random() * 40,
        vx: -1.8 + Math.random() * 3.6,
        vy: -2.2 - Math.random() * 2.2,
        life: 0,
        maxLife: 32 + Math.floor(Math.random() * 24),
        color: colors[i % colors.length],
        size: Math.random() > 0.4 ? 2 : 1,
        gravity: 0.08,
      });
    }
  }

  private updateParticles() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.life++;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    positions: number[],
    tick: number,
    opts: {
      isRacing: boolean;
      finished: boolean;
      stumbleUntil?: Record<number, number>;
      winnerId?: number;
    }
  ) {
    ctx.imageSmoothingEnabled = false;

    // 1. Compute smooth pack-following camera X
    let maxPos = 0;
    let sumPos = 0;
    for (let i = 0; i < 6; i++) {
      const p = positions[i] || 0;
      if (p > maxPos) maxPos = p;
      sumPos += p;
    }
    const avgPos = sumPos / 6;
    const focusProgress = (maxPos * 0.72 + avgPos * 0.28) / 1000;
    const focusWorldX = START_WORLD_X + focusProgress * RUN_WORLD_DIST;
    const maxCamX = FINISH_WORLD_X - CANVAS_W + 96;
    const targetCamX = Math.max(0, Math.min(maxCamX, focusWorldX - 245));

    if (tick === 0 && !opts.isRacing && !opts.finished) {
      this.cameraX = 0;
    } else if (opts.finished && !opts.isRacing) {
      this.cameraX = maxCamX;
    } else {
      this.cameraX += (targetCamX - this.cameraX) * 0.16;
    }

    const camX = Math.round(this.cameraX);
    const isMuddy = this.conditions.track === 'muddy';
    const isLoud = this.conditions.crowd === 'loud';

    // 2. Sky & Banded Horizon (Y = 0..34)
    this.drawSky(ctx, camX, tick, isMuddy);

    // 3. Distant Hills & Cypress Treeline (Parallax 0.18x, Y = 20..42)
    this.drawCountryside(ctx, camX, isMuddy);

    // 4. Vintage Grandstand, Tote Tower & Animated Crowd (Parallax 0.55x, Y = 20..82)
    this.drawGrandstandAndCrowd(ctx, camX, tick, isMuddy, isLoud, opts.isRacing, focusWorldX);

    // 5. Top White Timber Rail & Furlong Marker Poles (Parallax 1.0x, Y = 76..88)
    this.drawTopRailAndMarkers(ctx, camX);

    // 6. 6-Lane Textured Dirt / Muddy Track (Y = 88..226)
    this.drawTrackSurface(ctx, camX, isMuddy);

    // 7. Starting Gate Back Frame (worldX = START_WORLD_X)
    this.drawStartingGate(ctx, camX, opts.isRacing || opts.finished);

    // 8. Checkered Finish Line & Finial Post (worldX = FINISH_WORLD_X)
    this.drawFinishLine(ctx, camX);

    // 9. Update & Draw Horses + Hoof Particles (sorted top-to-bottom lane for natural 2.5D overlap)
    if (opts.isRacing) {
      this.updateParticles();
    }

    if (opts.finished && !this.finishBurstFired && opts.winnerId) {
      this.finishBurstFired = true;
      this.spawnFinishConfetti(opts.winnerId);
    }

    // Draw particles behind/around hooves
    for (const p of this.particles) {
      const sx = Math.round(p.x - camX);
      if (sx < -4 || sx > CANVAS_W + 4) continue;
      ctx.fillStyle = p.color;
      ctx.fillRect(sx, Math.round(p.y), p.size, p.size);
    }

    const offscreenLeft: { id: number; silk: string; lane: number }[] = [];

    for (let i = 0; i < 6; i++) {
      const horse = this.horses[i];
      if (!horse) continue;

      const pos = positions[i] || 0;
      const worldX = START_WORLD_X - 24 + (pos / 1000) * RUN_WORLD_DIST;
      const screenX = Math.round(worldX - camX);
      // Slight vertical lift so horses sit nicely centered in each 23px lane with 2.5D depth
      const screenY = TRACK_TOP + i * LANE_H - 3;

      let kind: HorseFrameKind = 'idle';
      let frameIdx = 0;
      const isStumbling = opts.isRacing && ((opts.stumbleUntil?.[horse.id] || 0) > tick);

      if (opts.isRacing && pos < 1000) {
        if (isStumbling) {
          kind = 'stumble';
          frameIdx = Math.floor(tick / 3) % 2;
          if (tick % 2 === 0) {
            this.spawnHoofParticles(worldX, screenY, true);
          }
        } else {
          kind = 'gallop';
          frameIdx = Math.floor((tick + i * 2) / 2) % 6;
          if ((tick + i) % 5 === 0) {
            this.spawnHoofParticles(worldX, screenY, false);
          }
        }
      } else if (!opts.isRacing && !opts.finished) {
        // Breathing / pawing idle animation at the starting gate
        kind = 'idle';
        frameIdx = Math.floor((tick + i * 7) / 18) % 2;
      } else {
        // Gentle cool-down after crossing finish line
        kind = 'idle';
        frameIdx = 0;
      }

      if (screenX < -38) {
        offscreenLeft.push({ id: horse.id, silk: HORSE_PALETTES[horse.id]?.silk || horse.silk, lane: i });
        continue;
      }

      drawHorseSprite(ctx, horse.id, kind, frameIdx, screenX, screenY, 1, {
        showShadow: true,
        showNumber: true,
      });

      // Crisp floating gold pixel pointer above the player's tipped horse
      if (this.tipHorseId === horse.id && !isStumbling) {
        const bob = Math.floor(tick / 8) % 2;
        const px = screenX + 18;
        const py = screenY - 4 + bob;
        ctx.fillStyle = '#1B1411';
        ctx.fillRect(px - 1, py - 1, 7, 3);
        ctx.fillRect(px, py + 2, 5, 1);
        ctx.fillRect(px + 1, py + 3, 3, 1);
        ctx.fillStyle = '#F2C94C';
        ctx.fillRect(px, py, 5, 1);
        ctx.fillRect(px + 1, py + 1, 3, 1);
        ctx.fillRect(px + 2, py + 2, 1, 1);
      }

      // Stumble alert badge above jockey
      if (isStumbling) {
        ctx.fillStyle = '#1B1411';
        ctx.fillRect(screenX + 20, screenY - 7, 5, 7);
        ctx.fillStyle = '#E9C46A';
        ctx.fillRect(screenX + 22, screenY - 6, 1, 3);
        ctx.fillRect(screenX + 22, screenY - 2, 1, 1);
      }
    }

    // Off-screen lagging horse silk tags on left edge
    for (const lag of offscreenLeft) {
      const ly = TRACK_TOP + lag.lane * LANE_H + 6;
      ctx.fillStyle = '#1B1411';
      ctx.fillRect(2, ly, 11, 9);
      ctx.fillStyle = lag.silk;
      ctx.fillRect(3, ly + 1, 9, 7);
      drawTinyDigit(ctx, lag.id, 6, ly + 2, '#FFFFFF', 1);
    }

    // 10. Foreground White Rail + Lush Turf Verge (Parallax 1.05x, Y = 224..233)
    this.drawForegroundRail(ctx, camX);

    // 11. Rain Streaks Overlay (when muddy)
    if (isMuddy) {
      this.drawRainOverlay(ctx, tick);
    }

    // 12. Native Pixel Progress Radar Bar (Y = 233..240)
    this.drawProgressRadar(ctx, positions);
  }

  private drawSky(ctx: CanvasRenderingContext2D, camX: number, tick: number, isMuddy: boolean) {
    const bands = isMuddy
      ? ['#4A5561', '#5D6975', '#737F8A', '#8A949C']
      : ['#7FA3BD', '#9BB8CC', '#C2D4D4', '#E5DFC8'];

    const bandH = 8;
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(0, i * bandH, CANVAS_W, bandH);
    }

    // Slow drifting pixel cumulus clouds (parallax 0.06x)
    const cloudOffset = Math.round(camX * 0.06 + tick * 0.08);
    const cloudFill = isMuddy ? '#6C7782' : '#FBF7EE';
    const cloudShadow = isMuddy ? '#4F5A66' : '#D9DEC8';

    for (let i = 0; i < 6; i++) {
      const cx = ((i * 96 - cloudOffset) % (CANVAS_W + 96) + (CANVAS_W + 96)) % (CANVAS_W + 96) - 48;
      const cy = 4 + (i % 2) * 6;
      ctx.fillStyle = cloudShadow;
      ctx.fillRect(cx + 2, cy + 5, 32, 3);
      ctx.fillStyle = cloudFill;
      ctx.fillRect(cx + 4, cy + 2, 26, 4);
      ctx.fillRect(cx + 9, cy, 14, 3);
      ctx.fillRect(cx + 1, cy + 4, 32, 2);
    }
  }

  private drawCountryside(ctx: CanvasRenderingContext2D, camX: number, isMuddy: boolean) {
    const hillScroll = Math.round(camX * 0.16);
    const hillFar = isMuddy ? '#445448' : '#6A8A58';
    const hillNear = isMuddy ? '#354539' : '#4E7041';
    const treeDark = isMuddy ? '#263329' : '#32522B';
    const treeLight = isMuddy ? '#384A3C' : '#4A733E';

    // Gentle stepped pixel hills
    for (let x = 0; x < CANVAS_W; x += 4) {
      const wx = x + hillScroll;
      const h1 = Math.round(Math.sin(wx * 0.015) * 4 + Math.cos(wx * 0.008) * 3);
      ctx.fillStyle = hillFar;
      ctx.fillRect(x, 26 + h1, 4, 16);

      const h2 = Math.round(Math.sin(wx * 0.022 + 1.5) * 3);
      ctx.fillStyle = hillNear;
      ctx.fillRect(x, 31 + h2, 4, 12);
    }

    // Cypress & oak silhouettes dotting the ridge
    const treeSpan = 540;
    for (let i = 0; i < 14; i++) {
      const tx = ((i * 39 - Math.round(camX * 0.24)) % treeSpan + treeSpan) % treeSpan - 20;
      if (tx < -12 || tx > CANVAS_W + 12) continue;
      if (i % 3 === 0) {
        // Tall slender cypress
        ctx.fillStyle = treeDark;
        ctx.fillRect(tx + 2, 20, 3, 16);
        ctx.fillRect(tx + 1, 23, 5, 11);
        ctx.fillStyle = treeLight;
        ctx.fillRect(tx + 2, 22, 2, 10);
      } else {
        // Rounded oak tree
        ctx.fillStyle = treeDark;
        ctx.fillRect(tx, 25, 10, 9);
        ctx.fillRect(tx + 2, 22, 6, 4);
        ctx.fillStyle = treeLight;
        ctx.fillRect(tx + 1, 24, 6, 4);
      }
    }
  }

  private drawGrandstandAndCrowd(
    ctx: CanvasRenderingContext2D,
    camX: number,
    tick: number,
    isMuddy: boolean,
    isLoud: boolean,
    isRacing: boolean,
    focusWorldX: number
  ) {
    const standCam = Math.round(camX * 0.55);

    // 1. Dark recessed timber stand interior (Y = 44..76)
    ctx.fillStyle = '#2A221C';
    ctx.fillRect(0, 44, CANVAS_W, 32);

    // Tiered wooden bleacher benches
    ctx.fillStyle = '#3D3127';
    ctx.fillRect(0, 52, CANVAS_W, 2);
    ctx.fillRect(0, 61, CANVAS_W, 2);
    ctx.fillRect(0, 70, CANVAS_W, 2);

    // 2. Vintage Tote Clock Tower (stands prominently around mid-course & finish)
    const towerPositions = [180, 620, 980];
    for (const twx of towerPositions) {
      const tx = twx - standCam;
      if (tx < -44 || tx > CANVAS_W + 44) continue;
      // Timber gable roof
      ctx.fillStyle = '#241C16';
      ctx.fillRect(tx + 2, 16, 36, 18);
      ctx.fillStyle = '#962E24';
      ctx.fillRect(tx, 14, 40, 4);
      ctx.fillRect(tx + 5, 11, 30, 3);
      ctx.fillRect(tx + 12, 8, 16, 3);
      // Cream trim & clock / tote display
      ctx.fillStyle = '#E8DFC8';
      ctx.fillRect(tx + 4, 19, 32, 14);
      ctx.fillStyle = '#1C1915';
      ctx.fillRect(tx + 6, 21, 28, 10);
      // Gold tote accents & day number
      ctx.fillStyle = '#D9A638';
      ctx.fillRect(tx + 8, 23, 10, 2);
      ctx.fillRect(tx + 8, 27, 14, 2);
      drawTinyDigit(ctx, this.day % 10 || 1, tx + 27, 23, '#FBF7EE', 1);
    }

    // 3. Striped Vintage Awning Canopy (Y = 34..45)
    const stripeW = 8;
    const firstStripe = Math.floor(standCam / stripeW) - 1;
    const numStripes = Math.ceil(CANVAS_W / stripeW) + 3;

    // Roof cornice shadow
    ctx.fillStyle = '#1F1914';
    ctx.fillRect(0, 33, CANVAS_W, 2);

    for (let i = 0; i < numStripes; i++) {
      const si = firstStripe + i;
      const sx = si * stripeW - standCam;
      const isAlt = ((si % 2) + 2) % 2 === 0;
      const topCol = isAlt ? '#F4EEE0' : '#2D5939';
      const botCol = isAlt ? '#DBD2BE' : '#1F4028';

      ctx.fillStyle = topCol;
      ctx.fillRect(sx, 35, stripeW, 7);
      // Scalloped awning valance
      ctx.fillStyle = botCol;
      ctx.fillRect(sx + 1, 42, stripeW - 2, 2);
      ctx.fillRect(sx + 2, 44, stripeW - 4, 1);
    }

    // 4. Fluttering Roof Pennants (Y = 26..34)
    const flagSpacing = 44;
    const firstFlag = Math.floor(standCam / flagSpacing) - 1;
    const flagColors = ['#C83232', '#D9A638', '#3B6E94', '#F4EEE0'];
    const wave = Math.floor(tick / 6) % 2;

    for (let i = 0; i < Math.ceil(CANVAS_W / flagSpacing) + 3; i++) {
      const fi = firstFlag + i;
      const fx = fi * flagSpacing - standCam;
      // Pole
      ctx.fillStyle = '#4A3D32';
      ctx.fillRect(fx, 25, 1, 9);
      ctx.fillStyle = '#D9A638';
      ctx.fillRect(fx, 24, 1, 1);
      // Pennant cloth
      ctx.fillStyle = flagColors[((fi % flagColors.length) + flagColors.length) % flagColors.length];
      ctx.fillRect(fx + 1, 25, 5, 3);
      ctx.fillRect(fx + 6, 26 + wave, 4, 2);
      ctx.fillRect(fx + 10, 26 + (1 - wave), 2, 1);
    }

    // 5. Animated Pixel Spectators (3 tiered rows, back to front)
    const packStandX = focusWorldX * 0.55;
    for (const sp of this.spectators) {
      const sx = sp.x - standCam;
      if (sx < -8 || sx > CANVAS_W + 8) continue;

      const baseY = 47 + sp.row * 9;
      const distToPack = Math.abs(sp.x - packStandX);
      const nearPackBoost = isRacing && distToPack < 75 ? 1.8 : 1;

      let bounce = 0;
      let armsUp = false;
      if (isRacing) {
        const speed = isLoud ? 0.42 : 0.14;
        const amp = isLoud ? 2.1 * nearPackBoost : 0.7 * nearPackBoost;
        const waveVal = Math.sin(tick * speed + sp.phase);
        bounce = waveVal > 0.35 ? -Math.min(3, Math.round(amp)) : 0;
        armsUp = (isLoud && waveVal > 0.25) || (distToPack < 50 && waveVal > 0.5);
      } else if (isLoud) {
        bounce = Math.sin(tick * 0.12 + sp.phase) > 0.7 ? -1 : 0;
      }

      const py = baseY + bounce;

      // Shoulders / Coat
      ctx.fillStyle = sp.coatDark;
      ctx.fillRect(sx, py + 4, 6, 5);
      ctx.fillStyle = sp.coat;
      ctx.fillRect(sx + 1, py + 4, 4, 4);

      // Head / Face
      ctx.fillStyle = sp.skin;
      ctx.fillRect(sx + 1, py + 1, 4, 3);

      // Hat / Hair
      ctx.fillStyle = sp.hat;
      if (sp.hatStyle === 0) {
        // Wide derby sun hat
        ctx.fillRect(sx, py, 6, 1);
        ctx.fillRect(sx + 1, py - 1, 4, 1);
      } else if (sp.hatStyle === 1) {
        // Boater / flat cap
        ctx.fillRect(sx + 1, py, 5, 1);
        ctx.fillRect(sx + 1, py - 1, 3, 1);
      } else {
        // Hair crown
        ctx.fillRect(sx + 1, py, 4, 1);
      }

      // Cheering arms / waving white race program!
      if (armsUp) {
        ctx.fillStyle = sp.coat;
        ctx.fillRect(sx - 1, py + 1, 1, 3);
        ctx.fillRect(sx + 6, py + 1, 1, 3);
        if (sp.hasProgram) {
          ctx.fillStyle = '#FBF7EE';
          ctx.fillRect(sx + 6, py - 1, 2, 2);
        }
      }
    }

    // 6. Wrought-iron structural columns every 88px (drawn over crowd for authentic depth)
    const bayW = 88;
    const firstBay = Math.floor(standCam / bayW) - 1;
    for (let i = 0; i < Math.ceil(CANVAS_W / bayW) + 3; i++) {
      const px = (firstBay + i) * bayW - standCam;
      ctx.fillStyle = '#1E1A16';
      ctx.fillRect(px, 44, 3, 33);
      ctx.fillStyle = '#4A433B';
      ctx.fillRect(px + 1, 44, 1, 33);
    }

    // 7. Trackside Boxwood Hedge & Flower Boxes (Y = 76..82)
    ctx.fillStyle = isMuddy ? '#233D22' : '#2D5429';
    ctx.fillRect(0, 76, CANVAS_W, 6);
    ctx.fillStyle = isMuddy ? '#325230' : '#42733C';
    for (let hx = -(standCam % 6); hx < CANVAS_W; hx += 6) {
      ctx.fillRect(hx, 76, 4, 2);
      ctx.fillRect(hx + 2, 78, 3, 2);
    }
    // Tiny marigolds & crimson blooms in the hedge
    for (let fx = -(standCam % 18); fx < CANVAS_W; fx += 18) {
      ctx.fillStyle = '#D9A638';
      ctx.fillRect(fx + 3, 78, 2, 1);
      ctx.fillStyle = '#C83232';
      ctx.fillRect(fx + 11, 79, 2, 1);
    }
  }

  private drawTopRailAndMarkers(ctx: CanvasRenderingContext2D, camX: number) {
    // Grass verge strip under top rail
    ctx.fillStyle = '#385E33';
    ctx.fillRect(0, 82, CANVAS_W, 6);

    // Top rail posts every 28px
    const postStep = 28;
    const firstPost = Math.floor(camX / postStep) - 1;
    for (let i = 0; i < Math.ceil(CANVAS_W / postStep) + 3; i++) {
      const px = (firstPost + i) * postStep - camX;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(px + 1, 88, 3, 2);
      ctx.fillStyle = '#D4CCB8';
      ctx.fillRect(px, 82, 2, 6);
    }

    // Continuous white horizontal rail beam
    ctx.fillStyle = '#FAF6EC';
    ctx.fillRect(0, 82, CANVAS_W, 2);
    ctx.fillStyle = '#C9C0AC';
    ctx.fillRect(0, 84, CANVAS_W, 1);

    // Furlong distance poles along the rail (1/4, 1/2, 3/4, Final Stretch)
    const milestones = [
      { frac: 0.25, label: '6' },
      { frac: 0.5, label: '4' },
      { frac: 0.75, label: '2' },
      { frac: 0.9, label: '1' },
    ];

    for (const m of milestones) {
      const mx = Math.round(START_WORLD_X + m.frac * RUN_WORLD_DIST - camX);
      if (mx < -12 || mx > CANVAS_W + 12) continue;
      // Red & white striped furlong pole
      ctx.fillStyle = '#FAF6EC';
      ctx.fillRect(mx, 72, 2, 16);
      ctx.fillStyle = '#C83232';
      ctx.fillRect(mx, 74, 2, 3);
      ctx.fillRect(mx, 80, 2, 3);
      // Small classic round furlong disc on top
      ctx.fillStyle = '#1B1411';
      ctx.fillRect(mx - 3, 66, 8, 7);
      ctx.fillStyle = m.label === '1' ? '#C83232' : '#FAF6EC';
      ctx.fillRect(mx - 2, 67, 6, 5);
      drawTinyDigit(
        ctx,
        Number(m.label),
        mx,
        67,
        m.label === '1' ? '#FFFFFF' : '#1B1411',
        1
      );
    }
  }

  private drawTrackSurface(ctx: CanvasRenderingContext2D, camX: number, isMuddy: boolean) {
    // 1. Alternating groomed dirt lane bands
    for (let i = 0; i < 6; i++) {
      const ly = TRACK_TOP + i * LANE_H;
      if (isMuddy) {
        ctx.fillStyle = i % 2 === 0 ? '#694E35' : '#5F462F';
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#BC9261' : '#B38858';
      }
      ctx.fillRect(0, ly, CANVAS_W, LANE_H);

      // Subtle groomed lane separator furrow
      if (i > 0) {
        ctx.fillStyle = isMuddy ? '#4D3825' : '#9B7346';
        ctx.fillRect(0, ly, CANVAS_W, 1);
      }
    }

    // 2. Dirt pebbles & harrow ruts scrolling cleanly
    const speckDark = isMuddy ? '#4A3522' : '#966E42';
    const speckLight = isMuddy ? '#7D6044' : '#CFA878';
    for (const sp of this.specks) {
      const sx = sp.x - camX;
      if (sx < -6 || sx > CANVAS_W + 6) continue;
      ctx.fillStyle = sp.dark ? speckDark : speckLight;
      ctx.fillRect(sx, sp.y, sp.w, 1);
    }

    // 3. Organic stepped pixel-art mud puddles (muddy track)
    if (isMuddy) {
      for (const p of this.puddles) {
        const px = p.x - camX;
        if (px < -p.w - 4 || px > CANVAS_W + 4) continue;
        const py = TRACK_TOP + p.lane * LANE_H + p.yOff;
        // Soft outer wet mud halo (stepped oval silhouette)
        ctx.fillStyle = '#4B3623';
        ctx.fillRect(px + 2, py - 1, p.w - 4, 1);
        ctx.fillRect(px, py, p.w, p.h);
        ctx.fillRect(px + 2, py + p.h, p.w - 4, 1);
        // Deep standing water basin
        ctx.fillStyle = '#362618';
        ctx.fillRect(px + 2, py + 1, p.w - 4, Math.max(1, p.h - 2));
        ctx.fillRect(px + 4, py, p.w - 8, p.h);
        // Glistening sky-reflection sheen
        ctx.fillStyle = '#8295A3';
        ctx.fillRect(px + 4, py + 1, Math.max(3, Math.floor(p.w * 0.36)), 1);
        ctx.fillStyle = '#A8BAC7';
        ctx.fillRect(px + 5, py + 1, 2, 1);
      }
    } else {
      // Subtle groomed dirt harrow tracks & sandy sheen on dry track
      for (let i = 0; i < 6; i++) {
        const ly = TRACK_TOP + i * LANE_H;
        ctx.fillStyle = 'rgba(255, 240, 210, 0.08)';
        ctx.fillRect(0, ly + 6, CANVAS_W, 2);
        ctx.fillStyle = 'rgba(90, 58, 28, 0.08)';
        ctx.fillRect(0, ly + 15, CANVAS_W, 2);
      }
    }

    // 4. Stenciled white lane numbers near the starting gate
    for (let i = 0; i < 6; i++) {
      const nx = START_WORLD_X + 20 - camX;
      if (nx > -10 && nx < CANVAS_W + 10) {
        drawTinyDigit(
          ctx,
          i + 1,
          nx,
          TRACK_TOP + i * LANE_H + 9,
          isMuddy ? 'rgba(250, 246, 236, 0.30)' : 'rgba(250, 246, 236, 0.48)',
          1
        );
      }
    }
  }

  private drawStartingGate(ctx: CanvasRenderingContext2D, camX: number, gatesOpen: boolean) {
    const gx = START_WORLD_X - camX;
    if (gx < -40 || gx > CANVAS_W + 30) return;

    // Overhead white steel gantry truss with cross-bracing
    ctx.fillStyle = '#1F1B17';
    ctx.fillRect(gx - 25, TRACK_TOP - 8, 37, 8);
    ctx.fillStyle = '#EAE3D2';
    ctx.fillRect(gx - 24, TRACK_TOP - 7, 35, 2);
    ctx.fillRect(gx - 24, TRACK_TOP - 2, 35, 2);
    ctx.fillStyle = '#7D766B';
    for (let bx = -22; bx <= 8; bx += 6) {
      ctx.fillRect(gx + bx, TRACK_TOP - 5, 2, 3);
      ctx.fillRect(gx + bx + 2, TRACK_TOP - 4, 2, 1);
    }

    // Steel stall dividers, stall number plates, & gate doors
    for (let i = 0; i < 6; i++) {
      const ly = TRACK_TOP + i * LANE_H;
      // Stall shadow on ground
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(gx - 22, ly + LANE_H - 2, 32, 2);

      // Back & front stall structural posts
      ctx.fillStyle = '#6E685E';
      ctx.fillRect(gx - 22, ly, 2, LANE_H);
      ctx.fillStyle = '#FAF6EC';
      ctx.fillRect(gx + 8, ly, 2, LANE_H);

      // Dark numbered stall header plate on each stall
      ctx.fillStyle = '#1F1B17';
      ctx.fillRect(gx - 2, ly + 1, 7, 7);
      drawTinyDigit(ctx, i + 1, gx, ly + 2, '#E9C46A', 1);

      // Gate door bars (closed vertically before start, swung open outward once racing)
      if (!gatesOpen) {
        ctx.fillStyle = '#C83232';
        ctx.fillRect(gx + 10, ly + 3, 2, LANE_H - 6);
        ctx.fillStyle = '#FAF6EC';
        ctx.fillRect(gx + 10, ly + 7, 2, 2);
        ctx.fillRect(gx + 10, ly + 13, 2, 2);
      } else {
        ctx.fillStyle = '#C83232';
        ctx.fillRect(gx + 10, ly + 1, 7, 2);
        ctx.fillRect(gx + 10, ly + LANE_H - 3, 7, 2);
      }
    }
  }

  private drawFinishLine(ctx: CanvasRenderingContext2D, camX: number) {
    const fx = FINISH_WORLD_X - camX;
    if (fx < -24 || fx > CANVAS_W + 24) return;

    // Crisp 2-column checkerboard wire across all 6 lanes
    const sq = 4;
    for (let y = TRACK_TOP; y < TRACK_TOP + LANE_H * 6; y += sq) {
      const parity = Math.floor((y - TRACK_TOP) / sq) % 2;
      ctx.fillStyle = parity === 0 ? '#FAF6EC' : '#1B1714';
      ctx.fillRect(fx, y, sq, sq);
      ctx.fillStyle = parity === 0 ? '#1B1714' : '#FAF6EC';
      ctx.fillRect(fx + sq, y, sq, sq);
    }

    // Classic Ascot red-and-white finish finial post on top rail
    ctx.fillStyle = '#1B1411';
    ctx.fillRect(fx + 2, TRACK_TOP - 24, 5, 24);
    ctx.fillStyle = '#C83232';
    ctx.fillRect(fx + 3, TRACK_TOP - 23, 3, 22);
    ctx.fillStyle = '#FAF6EC';
    ctx.fillRect(fx + 3, TRACK_TOP - 19, 3, 3);
    ctx.fillRect(fx + 3, TRACK_TOP - 11, 3, 3);
    // Golden finial sphere at top of finish post
    ctx.fillStyle = '#E2B448';
    ctx.fillRect(fx + 2, TRACK_TOP - 28, 5, 4);
    ctx.fillStyle = '#FAF6EC';
    ctx.fillRect(fx + 3, TRACK_TOP - 27, 1, 1);

    // Matching lower red finish post on foreground rail
    ctx.fillStyle = '#C83232';
    ctx.fillRect(fx + 3, TRACK_TOP + LANE_H * 6 - 2, 3, 10);
    ctx.fillStyle = '#E2B448';
    ctx.fillRect(fx + 2, TRACK_TOP + LANE_H * 6 - 4, 5, 3);
  }

  private drawForegroundRail(ctx: CanvasRenderingContext2D, camX: number) {
    const railY = TRACK_TOP + LANE_H * 6; // 226
    // Lush emerald turf verge
    ctx.fillStyle = '#365C30';
    ctx.fillRect(0, railY, CANVAS_W, 8);
    ctx.fillStyle = '#4B7A42';
    for (let gx = -(Math.round(camX * 1.04) % 8); gx < CANVAS_W; gx += 8) {
      ctx.fillRect(gx, railY + 2, 3, 1);
      ctx.fillRect(gx + 4, railY + 5, 3, 1);
    }

    // Foreground fast-moving white rail posts (1.04x parallax for extra speed!)
    const fgCam = Math.round(camX * 1.04);
    const postStep = 32;
    const firstPost = Math.floor(fgCam / postStep) - 1;
    for (let i = 0; i < Math.ceil(CANVAS_W / postStep) + 3; i++) {
      const px = (firstPost + i) * postStep - fgCam;
      ctx.fillStyle = '#CFC7B4';
      ctx.fillRect(px, railY - 1, 2, 6);
    }

    // Top white horizontal beam
    ctx.fillStyle = '#FAF6EC';
    ctx.fillRect(0, railY - 2, CANVAS_W, 2);
    ctx.fillStyle = '#B8AF9B';
    ctx.fillRect(0, railY, CANVAS_W, 1);
  }

  private drawRainOverlay(ctx: CanvasRenderingContext2D, tick: number) {
    ctx.fillStyle = 'rgba(210, 224, 235, 0.32)';
    for (let i = 0; i < 48; i++) {
      const rx = ((i * 37 - tick * 5) % CANVAS_W + CANVAS_W) % CANVAS_W;
      const ry = ((i * 29 + tick * 9) % (CANVAS_H - 10));
      ctx.fillRect(rx, ry, 1, 4);
      ctx.fillRect(rx - 1, ry + 4, 1, 3);
    }
  }

  private drawProgressRadar(ctx: CanvasRenderingContext2D, positions: number[]) {
    const barY = 233;
    ctx.fillStyle = '#1B1814';
    ctx.fillRect(0, barY, CANVAS_W, 7);

    // Inner track groove
    const padL = 14;
    const padR = 14;
    const span = CANVAS_W - padL - padR;
    ctx.fillStyle = '#332D26';
    ctx.fillRect(padL, barY + 3, span, 1);

    // Finish marker tick on right end
    ctx.fillStyle = '#FAF6EC';
    ctx.fillRect(CANVAS_W - padR, barY + 1, 2, 5);

    // Horse silk dots
    for (let i = 0; i < 6; i++) {
      const horse = this.horses[i];
      if (!horse) continue;
      const pal = HORSE_PALETTES[horse.id];
      const frac = Math.min(1, Math.max(0, (positions[i] || 0) / 1000));
      const dx = Math.round(padL + frac * (span - 3));
      const dy = barY + 1 + (i % 2);
      ctx.fillStyle = pal ? pal.silk : horse.silk;
      ctx.fillRect(dx, dy, 3, 3);
    }
  }

  /**
   * Captures a dramatic 2.4x telephoto zoomed-in photo-finish print centered on the
   * winning horse crossing the checkered wire, graded like a classic silver-halide
   * racecourse press photograph with official red mirror wire and optical ruler.
   */
  public renderPhotoFinishZoom(
    targetCanvas: HTMLCanvasElement,
    positions: number[],
    tick: number,
    winnerId: number,
    stumbleUntil?: Record<number, number>
  ) {
    const outW = 300;
    const outH = 168;
    targetCanvas.width = outW;
    targetCanvas.height = outH;
    const outCtx = targetCanvas.getContext('2d');
    if (!outCtx) return;

    // 1. Render full scene cleanly onto offscreen buffer positioned directly at the wire
    const off = document.createElement('canvas');
    off.width = CANVAS_W;
    off.height = CANVAS_H;
    const ctx = off.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const camX = Math.round(FINISH_WORLD_X - 286);
    const fx = FINISH_WORLD_X - camX; // 286
    const isMuddy = this.conditions.track === 'muddy';
    const isLoud = this.conditions.crowd === 'loud';

    this.drawSky(ctx, camX, tick, isMuddy);
    this.drawCountryside(ctx, camX, isMuddy);
    this.drawGrandstandAndCrowd(ctx, camX, tick, isMuddy, isLoud, true, FINISH_WORLD_X);
    this.drawTopRailAndMarkers(ctx, camX);
    this.drawTrackSurface(ctx, camX, isMuddy);
    this.drawFinishLine(ctx, camX);

    // Draw all 6 horses in full gallop stride at their exact finish positions
    let winnerLaneIdx = 0;
    for (let i = 0; i < 6; i++) {
      const horse = this.horses[i];
      if (!horse) continue;
      if (horse.id === winnerId) winnerLaneIdx = i;

      const pos = positions[i] || 0;
      const worldX = START_WORLD_X - 24 + (pos / 1000) * RUN_WORLD_DIST;
      const screenX = Math.round(worldX - camX);
      const screenY = TRACK_TOP + i * LANE_H - 3;

      const isStumbling = (stumbleUntil?.[horse.id] || 0) > tick;
      const kind: HorseFrameKind = isStumbling ? 'stumble' : 'gallop';
      // Ensure winning horse is caught mid-extended stride crossing the wire!
      const frameIdx = horse.id === winnerId ? 2 : Math.floor((tick + i * 2) / 2) % 6;

      if (screenX > -42 && screenX < CANVAS_W + 42) {
        drawHorseSprite(ctx, horse.id, kind, frameIdx, screenX, screenY, 1, {
          showShadow: true,
          showNumber: true,
        });
      }
    }

    this.drawForegroundRail(ctx, camX);
    if (isMuddy) {
      this.drawRainOverlay(ctx, tick);
    }

    // 2. Compute tight telephoto crop around the finish wire & winning horse's lane
    const cropW = 150;
    const cropH = 84;
    // Place the finish wire ~68% across the photo so we see the winner + chasing runners clearly
    const cropX = Math.max(0, Math.min(CANVAS_W - cropW, fx - Math.round(cropW * 0.68)));
    const winnerCenterY = TRACK_TOP + winnerLaneIdx * LANE_H + 10;
    const minCropY = TRACK_TOP - 20;
    const maxCropY = TRACK_TOP + LANE_H * 6 - cropH + 8;
    const cropY = Math.max(minCropY, Math.min(maxCropY, Math.round(winnerCenterY - cropH / 2)));

    // 3. Draw crisp 2x zoomed pixels into target canvas
    outCtx.imageSmoothingEnabled = false;
    outCtx.drawImage(off, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

    // 4. Warm archival silver-gelatin press-photo grading (keeps subtle jockey silk tint!)
    const imgData = outCtx.getImageData(0, 0, outW, outH);
    const data = imgData.data;
    const cx = outW * 0.5;
    const cy = outH * 0.5;
    const maxDist = Math.hypot(cx, cy);

    for (let y = 0; y < outH; y++) {
      // Subtle darkroom scanline cadence
      const scanDim = y % 3 === 0 ? 0.965 : 1.0;
      for (let x = 0; x < outW; x++) {
        const idx = (y * outW + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        // Perceived luminance + press film S-curve contrast
        let lum = 0.299 * r + 0.587 * g + 0.114 * b;
        lum = ((lum / 255 - 0.5) * 1.18 + 0.52) * 255;
        lum = Math.max(0, Math.min(255, lum));

        // Warm archival silver-halide paper tint
        const warmR = Math.min(255, lum * 1.04 + 6);
        const warmG = Math.min(255, lum * 0.99 + 3);
        const warmB = Math.min(255, lum * 0.88);

        // Blend 56% archival monochrome + 44% original color so silks read clearly!
        let fr = warmR * 0.56 + r * 0.44;
        let fg = warmG * 0.56 + g * 0.44;
        let fb = warmB * 0.56 + b * 0.44;

        // Deterministic fine film grain + lens vignette
        const grain = (((x * 37 + y * 91) ^ (x * 13)) % 11) - 5;
        const dist = Math.hypot(x - cx, y - cy) / maxDist;
        const vig = 1 - Math.pow(dist, 2.4) * 0.28;

        data[idx] = Math.max(0, Math.min(255, (fr + grain) * vig * scanDim));
        data[idx + 1] = Math.max(0, Math.min(255, (fg + grain) * vig * scanDim));
        data[idx + 2] = Math.max(0, Math.min(255, (fb + grain) * vig * scanDim));
      }
    }
    outCtx.putImageData(imgData, 0, 0);

    // 5. Official Stewards' Slit-Camera Red Mirror Wire aligned directly to the finish line
    const wireOutX = Math.round((fx - cropX) * (outW / cropW)) + 1;
    outCtx.fillStyle = 'rgba(214, 40, 40, 0.88)';
    outCtx.fillRect(wireOutX, 0, 2, outH);
    outCtx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    outCtx.fillRect(wireOutX + 2, 0, 1, outH);

    // 6. Top Optical Timing Calibration Ruler Strip
    outCtx.fillStyle = 'rgba(20, 17, 14, 0.72)';
    outCtx.fillRect(0, 0, outW, 11);
    for (let tx = 4; tx < outW; tx += 6) {
      const major = tx % 30 === 4;
      outCtx.fillStyle = major ? '#FAF6EC' : 'rgba(250, 246, 236, 0.45)';
      outCtx.fillRect(tx, major ? 2 : 5, 1, major ? 7 : 4);
    }
    // Red wire index marker on ruler
    outCtx.fillStyle = '#E63946';
    outCtx.fillRect(wireOutX - 2, 1, 6, 9);
    outCtx.fillStyle = '#FAF6EC';
    outCtx.fillRect(wireOutX, 2, 2, 7);

    // 7. Crisp inner camera viewfinder corner brackets
    outCtx.fillStyle = 'rgba(250, 246, 236, 0.72)';
    // Top-left (below ruler)
    outCtx.fillRect(6, 16, 10, 1);
    outCtx.fillRect(6, 16, 1, 10);
    // Top-right
    outCtx.fillRect(outW - 16, 16, 10, 1);
    outCtx.fillRect(outW - 7, 16, 1, 10);
    // Bottom-left
    outCtx.fillRect(6, outH - 7, 10, 1);
    outCtx.fillRect(6, outH - 16, 1, 10);
    // Bottom-right
    outCtx.fillRect(outW - 16, outH - 7, 10, 1);
    outCtx.fillRect(outW - 7, outH - 16, 1, 10);

    // 8. Emulsion corner timestamp imprint
    outCtx.fillStyle = 'rgba(20, 17, 14, 0.68)';
    outCtx.fillRect(8, outH - 19, 86, 11);
    outCtx.fillStyle = '#DFB04C';
    outCtx.font = 'bold 8px monospace';
    outCtx.fillText(`WIRE · CAM-01`, 12, outH - 11);
  }
}

// Mini crisp splash-screen gate preview using the same upgraded track & horse sprites
export function renderSplashGateScene(
  ctx: CanvasRenderingContext2D,
  horses: Horse[],
  conditions: RaceCard['conditions'],
  tick = 0
) {
  ctx.imageSmoothingEnabled = false;
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const isMuddy = conditions.track === 'muddy';

  // Top miniature grandstand awning strip (Y = 0..24)
  ctx.fillStyle = isMuddy ? '#5D6975' : '#9BB8CC';
  ctx.fillRect(0, 0, w, 10);
  for (let x = 0; x < w; x += 8) {
    ctx.fillStyle = (x / 8) % 2 === 0 ? '#F4EEE0' : '#2D5939';
    ctx.fillRect(x, 8, 8, 6);
  }
  ctx.fillStyle = '#2D5429';
  ctx.fillRect(0, 14, w, 6);
  ctx.fillStyle = '#FAF6EC';
  ctx.fillRect(0, 20, w, 2);

  // 6 lanes starting at Y = 22
  const laneH = Math.floor((h - 24) / 6);
  for (let i = 0; i < 6; i++) {
    const ly = 22 + i * laneH;
    ctx.fillStyle = isMuddy
      ? i % 2 === 0 ? '#694E35' : '#5F462F'
      : i % 2 === 0 ? '#BC9261' : '#B38858';
    ctx.fillRect(0, ly, w, laneH);
    if (i > 0) {
      ctx.fillStyle = isMuddy ? '#4D3825' : '#9B7346';
      ctx.fillRect(0, ly, w, 1);
    }

    // Starting gate box
    ctx.fillStyle = '#8F887A';
    ctx.fillRect(10, ly, 2, laneH);
    ctx.fillStyle = '#FAF6EC';
    ctx.fillRect(54, ly, 2, laneH);
    ctx.fillStyle = '#C83232';
    ctx.fillRect(56, ly + 3, 2, laneH - 6);

    const horse = horses[i];
    if (horse) {
      const frame = Math.floor((tick + i * 5) / 20) % 2;
      drawHorseSprite(ctx, horse.id, 'idle', frame, 12, ly + 1, 1, {
        showShadow: true,
        showNumber: true,
      });

      const pal = HORSE_PALETTES[horse.id];
      ctx.fillStyle = pal.silk;
      ctx.fillRect(66, ly + 9, 7, 7);
      drawTinyDigit(ctx, horse.id, 68, ly + 10, '#FFFFFF', 1);

      ctx.fillStyle = '#FDFBF7';
      ctx.font = 'bold 10px Georgia, serif';
      ctx.fillText(horse.name, 78, ly + 16);
    }
  }
}
