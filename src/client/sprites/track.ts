// Handcrafted 16-bit Pixel-Art Racecourse World Renderer (440x240 native pixel space)
// Features: Parallax sky/clouds/rain/snow/night-stars, countryside hills, vintage Ascot-style grandstand,
// animated spectators (quiet vs loud wave), tote clock tower, warm night floodlights & string lanterns,
// opening starting gates, 6-lane textured dry/muddy/snow/night track, furlong poles, hoof particle system,
// checkered finish wire, and bottom progress radar bar.

import type { Horse, RaceCard, ReplayPhaseStarts } from '../../shared/types.js';
import { drawHorseSprite, drawTinyDigit, HORSE_PALETTES, resolveHorsePalette, type HorseFrameKind } from './horses.js';
import type { HorseOutfit } from './accessories.js';
import { distancePostsFor } from '../replay/posts.js';

export type VisualTrack = 'dry' | 'muddy' | 'snow' | 'night';

export function normalizeVisualTrack(track?: string): VisualTrack {
  if (track === 'muddy' || track === 'snow' || track === 'night') return track;
  return 'dry';
}

export const CANVAS_W = 440;
export const CANVAS_H = 240;

const TRACK_TOP = 88;
const LANE_H = 23; // 6 lanes * 23 = 138px (Y = 88..226)
const START_WORLD_X = 56;
const RUN_WORLD_DIST = 2600; // Longer classic racecourse so steady 25-35s races scroll at crisp full-gallop speed
const FINISH_WORLD_X = START_WORLD_X + RUN_WORLD_DIST;

// Rhythmic stadium floodlight pylon world X positions along the full 2600px course + flanking finish wire
const FLOODLIGHT_WORLD_XS = [
  START_WORLD_X + 26,
  START_WORLD_X + 240,
  START_WORLD_X + 470,
  START_WORLD_X + 700,
  START_WORLD_X + 930,
  START_WORLD_X + 1160,
  START_WORLD_X + 1390,
  START_WORLD_X + 1620,
  START_WORLD_X + 1850,
  START_WORLD_X + 2080,
  START_WORLD_X + 2310,
  FINISH_WORLD_X - 42,
  FINISH_WORLD_X + 36,
];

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

interface NightStar {
  x: number;
  y: number;
  phase: number;
  bright: boolean;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface CrowdPopup {
  kind: 'bell' | 'carrot';
  startTick: number;
  untilTick: number;
}

export class RaceTrackRenderer {
  private conditions: RaceCard['conditions'];
  private visualTrack: VisualTrack;
  private horses: Horse[];
  private day: number;
  private tipHorseId: number | null = null;
  private outfits: Record<number, HorseOutfit> = {};

  private spectators: Spectator[] = [];
  private puddles: Puddle[] = [];
  private specks: TurfSpeck[] = [];
  private stars: NightStar[] = [];
  private particles: Particle[] = [];
  private cameraX = 0;
  private cameraVel = 0;
  private viewW = CANVAS_W;
  private finishBurstFired = false;
  private phasePositions: number[] = [];

  constructor(
    horses: Horse[],
    conditions: RaceCard['conditions'],
    day = 1,
    visualTrackOverride?: VisualTrack
  ) {
    this.horses = horses;
    this.conditions = conditions;
    this.visualTrack = visualTrackOverride ?? normalizeVisualTrack(conditions.track);
    this.day = day;
    this.generateWorldDetails();
  }

  public setVisualTrack(track: VisualTrack) {
    this.visualTrack = track;
    this.particles = [];
  }

  public getVisualTrack(): VisualTrack {
    return this.visualTrack;
  }

  public setTipHorse(horseId: number | null) {
    this.tipHorseId = horseId;
  }

  public setPhaseTicks(phases?: ReplayPhaseStarts, frames?: number[][]) {
    if (!phases || !frames || frames.length === 0) {
      this.phasePositions = [];
      return;
    }
    const ticks = [phases.order, phases.settle, phases.move, phases.stretch, phases.wire];
    const out: number[] = [];
    for (const t of ticks) {
      if (t > 0 && t < frames.length) {
        const leaderPos = Math.max(...frames[t]);
        if (leaderPos > 20 && leaderPos < 980) out.push(leaderPos);
      }
    }
    this.phasePositions = out;
  }

  public setOutfits(outfits: Record<number, HorseOutfit>) {
    this.outfits = outfits;
  }

  /** Interactive tap-to-cheer burst during live race (purely visual, never alters race outcome) */
  public triggerCheerBurst(horseId?: number) {
    const pal = resolveHorsePalette(horseId || 1);
    const colors = [pal.silk, pal.silkAccent, '#FFE27A', '#FAF6EC'];
    const baseX = this.cameraX + 18;
    const spanW = Math.max(80, this.viewW - 36);
    for (let i = 0; i < 16; i++) {
      this.particles.push({
        x: baseX + Math.random() * spanW,
        y: 56 + Math.random() * 20,
        vx: -1.1 + Math.random() * 2.2,
        vy: -1.6 - Math.random() * 1.8,
        life: 0,
        maxLife: 20 + Math.floor(Math.random() * 14),
        color: colors[i % colors.length],
        size: i % 3 === 0 ? 2 : 1,
        gravity: 0.085,
      });
    }
  }

  public resetCamera() {
    this.cameraX = 0;
    this.cameraVel = 0;
    this.particles = [];
    this.finishBurstFired = false;
  }

  /** Kicks up a crisp dust burst from all 6 stalls the moment the starting gates burst open. */
  public spawnGateBreakBurst() {
    const track = this.visualTrack;
    const colors =
      track === 'muddy'
        ? ['#4D3823', '#6B4F35', '#9AB0BE']
        : track === 'snow'
          ? ['#FFFFFF', '#DCEBF7', '#B8D1E6']
          : ['#E2C596', '#C8A46E', '#FAF0DC'];
    for (let lane = 0; lane < 6; lane++) {
      const ly = TRACK_TOP + lane * LANE_H + 14;
      for (let k = 0; k < 4; k++) {
        this.particles.push({
          x: START_WORLD_X - 8 + Math.random() * 10,
          y: ly + (Math.random() - 0.5) * 6,
          vx: -1.0 - Math.random() * 1.4,
          vy: -0.6 - Math.random() * 0.9,
          life: 0,
          maxLife: 16 + Math.floor(Math.random() * 10),
          color: colors[(lane + k) % colors.length],
          size: k % 2 === 0 ? 2 : 1,
          gravity: 0.04,
        });
      }
    }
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
    // Grandstand layer scrolls at 0.55x so span covers the entire 2600px course + viewport margin
    const standSpan = Math.ceil(FINISH_WORLD_X * 0.55) + 600;
    for (let row = 0; row < 3; row++) {
      const step = 9;
      for (let sx = 6; sx < standSpan; sx += step) {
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

    // 2. Mud puddles & dry dirt specks across the entire 2600px track
    this.puddles = [];
    for (let i = 0; i < 72; i++) {
      this.puddles.push({
        x: START_WORLD_X + 60 + Math.floor(rand() * (RUN_WORLD_DIST - 80)),
        lane: Math.floor(rand() * 6),
        yOff: 5 + Math.floor(rand() * 11),
        w: 14 + Math.floor(rand() * 18),
        h: 4 + Math.floor(rand() * 4),
      });
    }

    this.specks = [];
    for (let i = 0; i < 400; i++) {
      this.specks.push({
        x: Math.floor(rand() * (FINISH_WORLD_X + 260)),
        y: TRACK_TOP + 3 + Math.floor(rand() * (LANE_H * 6 - 6)),
        w: 2 + Math.floor(rand() * 5),
        dark: rand() > 0.45,
      });
    }

    // 3. Seeded stars across the night sky (covers wide panoramic desktop viewports too)
    this.stars = [];
    for (let i = 0; i < 64; i++) {
      this.stars.push({
        x: Math.floor(rand() * 720),
        y: 2 + Math.floor(rand() * 24),
        phase: rand() * Math.PI * 2,
        bright: rand() > 0.65,
      });
    }
  }

  private spawnHoofParticles(worldX: number, worldY: number, isStumble: boolean) {
    const track = this.visualTrack;
    const count = isStumble ? 7 : 2;

    for (let i = 0; i < count; i++) {
      const colors =
        track === 'muddy'
          ? ['#3D2B1A', '#4F3823', '#8CA3B0']
          : track === 'snow'
            ? ['#FFFFFF', '#DCE8F2', '#9FB4C7']
            : track === 'night'
              ? ['#DDA963', '#B07D42', '#6E4E2E']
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
        gravity: track === 'snow' ? 0.09 : 0.14,
      });
    }
  }

  private spawnFinishConfetti(winnerId: number) {
    const pal = resolveHorsePalette(winnerId);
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

  private updateParticles(timeScale = 1) {
    const scale = Math.max(0.05, Math.min(2, timeScale));
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * scale;
      p.y += p.vy * scale;
      p.vy += p.gravity * scale;
      p.life += scale;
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
      hesitateUntil?: Record<number, number>;
      crowdPopups?: Record<number, CrowdPopup>;
      winnerId?: number;
      showPhotoWire?: boolean;
      snapCamera?: boolean;
      cutIn?: { horseId: number; kind: 'carrot' | 'bell' };
      /** Smooth 60fps time scale (e.g. 0.25 in slow-mo, 1.0 normal) for particles & weather */
      timeScale?: number;
      /** Frame delta time in seconds for frame-rate-independent camera damping */
      dt?: number;
      /** Smoothly eased telephoto zoom (1.0 normal -> 1.10 stretch -> 1.48 cut-in) */
      cameraZoom?: number;
      /** Optional horseId to center eased zoom on (e.g. during crowd cut-in) */
      focusHorseId?: number | null;
      /** Broadcast drama intensity 0..1 for subtle cinema letterbox bars & edge motion */
      dramaIntensity?: number;
      /** Horse id showing comic bell hop & exclamation during a bell cut-in */
      bellCutInHorseId?: number | null;
      /** Independent gallop animation clock so legs stay energetic in normal speed and slow cleanly in slow-mo */
      animTick?: number;
      /** 0..1 sweep progress for the red optical mirror wire during PHOTO finish */
      wireSweepProgress?: number;
      /** Subtle dim overlay 0..1 behind the Broadcast Close-Up Inset Card */
      dimOverlay?: number;
      /** Shows a tiny broadcast SLOW-MO bug inside the top cinema letterbox bar */
      showSlowMoBug?: boolean;
      /** U9: Smooth telephoto zoom on the legs of the two battling horses at a close finish */
      closeFinishZoom?: { amount: number; horseIds: [number, number]; lockWire?: boolean };
      /** True during the 1.2s PHOTO still freeze so particles and stride hold razor-still */
      isFrozenStill?: boolean;
      /** 0..1 direct-canvas white camera strobe flash during PHOTO capture */
      flashIntensity?: number;
    }
  ) {
    ctx.imageSmoothingEnabled = false;
    // 2x HiDPI pixel backing: exact 2x2 square pixels at 1.0x with zero distortion
    const dprScale = ctx.canvas.height >= 400 ? 2 : 1;
    this.viewW = Math.round((ctx.canvas.width || CANVAS_W) / dprScale);
    const viewH = Math.round((ctx.canvas.height || CANVAS_H) / dprScale);
    const dt = Math.max(0.004, Math.min(0.05, opts.dt ?? 1 / 60));
    const timeScale = Math.max(0.05, Math.min(2.5, opts.timeScale ?? 1));
    const animTick = opts.animTick ?? tick;

    // 1. Critically-damped physical rail-camera spring (smooth acceleration, inertia, zero sudden jerks)
    let maxPos = 0;
    let sumPos = 0;
    for (let i = 0; i < 6; i++) {
      const p = positions[i] || 0;
      if (p > maxPos) maxPos = p;
      sumPos += p;
    }
    const avgPos = sumPos / 6;
    const focusProgress = (maxPos * 0.78 + avgPos * 0.22) / 1000;
    const focusWorldX = START_WORLD_X + focusProgress * RUN_WORLD_DIST;
    const finishPad = Math.round(this.viewW * 0.22);
    // Gently shift anchor left in the final stretch so the checkered finish wire glides naturally into view
    const stretchBlend = Math.max(0, Math.min(1, (focusProgress - 0.7) / 0.26));
    const leadAnchor = this.viewW * (0.56 - stretchBlend * 0.08);
    const maxCamX = FINISH_WORLD_X - this.viewW + finishPad;
    const targetCamX = Math.max(0, Math.min(maxCamX, focusWorldX - leadAnchor));

    if (opts.snapCamera) {
      this.cameraX = targetCamX;
      this.cameraVel = 0;
    } else if (tick === 0 && !opts.isRacing && !opts.finished) {
      this.cameraX = 0;
      this.cameraVel = 0;
    } else if (opts.finished && !opts.isRacing) {
      this.cameraX = maxCamX;
      this.cameraVel = 0;
    } else {
      // Critically damped spring (zero overshoot, physical rail-cam inertia)
      const omega = 5.2 + stretchBlend * 2.2;
      const f = 1 + 2 * dt * omega;
      const oo = omega * omega;
      const hoo = dt * oo;
      const hhoo = dt * hoo;
      const detInv = 1 / (f + hhoo);
      const nextX = (f * this.cameraX + dt * this.cameraVel + hhoo * targetCamX) * detInv;
      const nextV = (this.cameraVel + hoo * (targetCamX - this.cameraX)) * detInv;
      this.cameraX = Math.max(0, Math.min(maxCamX, nextX));
      this.cameraVel = nextV;
    }

    const camX = this.cameraX;
    const track = this.visualTrack;
    const isLoud = this.conditions.crowd === 'loud';
    const yCrop = Math.max(0, CANVAS_H - viewH);

    ctx.save();
    ctx.scale(dprScale, dprScale);

    // U9: Telephoto leg-level zoom strictly during a close finish (margin < 0.5 lengths)
    const cfZoom = opts.closeFinishZoom;
    if (cfZoom && cfZoom.amount > 0.005) {
      const i0 = this.horses.findIndex((h) => h.id === cfZoom.horseIds[0]);
      const i1 = this.horses.findIndex((h) => h.id === cfZoom.horseIds[1]);
      if (i0 >= 0 && i1 >= 0) {
        const p0 = positions[i0] || 0;
        const p1 = positions[i1] || 0;
        const s0x = START_WORLD_X - 24 + (p0 / 1000) * RUN_WORLD_DIST - camX;
        const s1x = START_WORLD_X - 24 + (p1 / 1000) * RUN_WORLD_DIST - camX;
        const s0y = TRACK_TOP + i0 * LANE_H - 3;
        const s1y = TRACK_TOP + i1 * LANE_H - 3;

        // Focus right on the pounding legs & hooves of the two horses meeting the finish wire
        const avgLegX = (s0x + 20 + (s1x + 20)) / 2;
        const finishScreenX = FINISH_WORLD_X - camX;
        const wireWeight = cfZoom.lockWire ? 0.72 : 0.35;
        const rawFocalX = avgLegX * (1 - wireWeight) + finishScreenX * wireWeight;
        const rawFocalY = (s0y + 16 + (s1y + 16)) / 2 - yCrop;

        // Fit both horses' legs cleanly inside the frame even if they are in lanes 1 and 6
        const laneSpanY = Math.abs(i0 - i1) * LANE_H + 34;
        const usableH = Math.max(120, viewH - 26);
        const maxFitZoom = Math.min(2.15, Math.max(1.45, usableH / Math.max(96, laneSpanY)));
        const zoom = 1 + Math.max(0, Math.min(1, cfZoom.amount)) * (maxFitZoom - 1);

        const halfW = this.viewW / (2 * zoom);
        const halfH = viewH / (2 * zoom);
        const clampedX = Math.max(halfW, Math.min(this.viewW - halfW, rawFocalX));
        const clampedY = Math.max(halfH, Math.min(viewH - halfH, rawFocalY));

        ctx.translate(this.viewW / 2, viewH / 2);
        ctx.scale(zoom, zoom);
        ctx.translate(-clampedX, -clampedY);
      }
    }

    if (yCrop > 0) ctx.translate(0, -yCrop);

    // 2. Sky & Banded Horizon (Y = 0..34)
    this.drawSky(ctx, camX, tick, track);

    // 3. Distant Hills & Cypress Treeline (Parallax 0.18x, Y = 20..42)
    this.drawCountryside(ctx, camX, track);

    // 4. Vintage Grandstand, Tote Tower & Animated Crowd (Parallax 0.55x, Y = 20..82)
    this.drawGrandstandAndCrowd(ctx, camX, tick, track, isLoud, opts.isRacing, focusWorldX);

    // 4B. Night Stadium Floodlight Pylon Towers & Warm Volumetric Cones (behind top rail)
    if (track === 'night') {
      this.drawNightFloodlightTowers(ctx, camX, tick);
    }

    // 5. Top White Timber Rail & Furlong Marker Poles (Parallax 1.0x, Y = 76..88)
    this.drawTopRailAndMarkers(ctx, camX, track);

    // 6. 6-Lane Textured Dirt / Muddy / Snow / Night Track (Y = 88..226)
    this.drawTrackSurface(ctx, camX, track);

    // 7. Starting Gate Back Frame (worldX = START_WORLD_X)
    this.drawStartingGate(ctx, camX, opts.isRacing || opts.finished);

    // 8. Checkered Finish Line & Finial Post (worldX = FINISH_WORLD_X)
    this.drawFinishLine(ctx, camX);

    // 9. Update & Draw Horses + Hoof Particles (sorted top-to-bottom lane for natural 2.5D overlap)
    if (opts.isRacing && !opts.isFrozenStill) {
      this.updateParticles(timeScale * (dt * 30));
    }

    if (opts.finished && !this.finishBurstFired && opts.winnerId) {
      this.finishBurstFired = true;
      this.spawnFinishConfetti(opts.winnerId);
    }

    // Draw particles behind/around hooves
    for (const p of this.particles) {
      const sx = Math.round(p.x - camX);
      if (sx < -4 || sx > this.viewW + 4) continue;
      ctx.fillStyle = p.color;
      ctx.fillRect(sx, Math.round(p.y), p.size, p.size);
    }

    const offscreenLeft: { id: number; silk: string; lane: number }[] = [];

    for (let i = 0; i < 6; i++) {
      const horse = this.horses[i];
      if (!horse) continue;

      const pos = positions[i] || 0;
      const worldX = START_WORLD_X - 24 + (pos / 1000) * RUN_WORLD_DIST;
      const stumbleRem = opts.isRacing ? (opts.stumbleUntil?.[horse.id] || 0) - tick : 0;
      const hesitateRem = opts.isRacing ? (opts.hesitateUntil?.[horse.id] || 0) - tick : 0;
      const isStumbling = stumbleRem > 0;
      const isHesitating = !isStumbling && hesitateRem > 0;

      // For 'stumble': crisp parabolic hop; for 'hesitate': small recoil flinch; for bell cut-in: comic lift
      const isBellCutIn =
        (opts.cutIn?.kind === 'bell' && opts.cutIn.horseId === horse.id) ||
        opts.bellCutInHorseId === horse.id;
      const stumbleHopY = isStumbling
        ? Math.round(Math.sin(Math.min(1, stumbleRem / 14) * Math.PI) * 5)
        : 0;
      const flinchX = isHesitating ? (Math.floor(animTick) % 2 === 0 ? -1 : 1) : 0;
      const flinchY = isHesitating ? 1 : 0;
      const screenX = worldX - camX + flinchX;
      // Slight vertical lift so horses sit nicely centered in each 23px lane with 2.5D depth
      const screenY = TRACK_TOP + i * LANE_H - 3 - Math.max(stumbleHopY, flinchY, isBellCutIn ? 4 : 0);

      let kind: HorseFrameKind = 'idle';
      let frameIdx = 0;

      if (opts.isRacing && pos < 1000) {
        if (isStumbling) {
          kind = 'stumble';
          frameIdx = Math.floor(animTick / 3) % 2;
          if (Math.random() < 0.35 * timeScale) {
            this.spawnHoofParticles(worldX, screenY, true);
          }
        } else if (isHesitating && hesitateRem > 4) {
          // Brief flinch pose on the first beat of a bell hesitation, then right back into stride
          kind = 'stumble';
          frameIdx = 0;
        } else {
          kind = 'gallop';
          frameIdx = Math.floor((animTick + i * 2) / 2) % 6;
          if (Math.random() < 0.14 * timeScale) {
            this.spawnHoofParticles(worldX, screenY, false);
          }
        }
      } else if (!opts.isRacing && !opts.finished) {
        // Breathing / pawing idle animation at the starting gate
        kind = 'idle';
        frameIdx = Math.floor((animTick + i * 7) / 18) % 2;
      } else {
        // Gentle cool-down after crossing finish line
        kind = 'idle';
        frameIdx = 0;
      }

      if (screenX < -38) {
        offscreenLeft.push({ id: horse.id, silk: resolveHorsePalette(horse.id).silk || horse.silk, lane: i });
        continue;
      }

      drawHorseSprite(ctx, horse.id, kind, frameIdx, screenX, screenY, 1, {
        showShadow: true,
        showNumber: false,
        outfit: this.outfits[horse.id],
      });

      // Unicorn delicate pastel starlight trail while galloping or idling (only when slot 6 is still default unicorn)
      if (resolveHorsePalette(horse.id).isUnicorn && (opts.isRacing ? Math.floor(tick) % 3 === 0 : tick % 10 === 0)) {
        const sparkColors = ['#FFF6C2', '#FF94CC', '#8CC8FF', '#C79BFF'];
        this.particles.push({
          x: worldX + 4 + Math.random() * 14,
          y: screenY + 6 + Math.random() * 11,
          vx: opts.isRacing ? -0.9 - Math.random() * 0.9 : (Math.random() - 0.5) * 0.3,
          vy: -0.35 - Math.random() * 0.45,
          life: 0,
          maxLife: 14 + Math.floor(Math.random() * 8),
          color: sparkColors[Math.floor(Math.random() * sparkColors.length)],
          size: 1,
          gravity: 0.01,
        });
      }

      // Cold-air horse breath vapor puffs on snow tracks
      if (track === 'snow') {
        const breathCycle = (tick + i * 11) % 24;
        if (breathCycle < 10) {
          const bx = screenX + 31 + Math.floor(breathCycle * 0.6);
          const by = screenY + 7 - Math.floor(breathCycle * 0.35);
          ctx.fillStyle = breathCycle < 5 ? 'rgba(242, 249, 255, 0.72)' : 'rgba(225, 240, 252, 0.38)';
          ctx.fillRect(bx, by, breathCycle < 6 ? 2 : 3, 2);
        }
      }

      // Unmistakable high-contrast YOUR TIP marker inside the horse's own lane (never overlaps lane above)
      if (this.tipHorseId !== null && this.tipHorseId > 0 && this.tipHorseId === horse.id) {
        const px = Math.max(2, screenX - 21);
        const py = screenY + 7;
        // Compact crisp gold-on-ink "TIP" tag + right-pointing arrow toward the horse
        ctx.fillStyle = '#1B1411';
        ctx.fillRect(px - 1, py - 1, 21, 9);
        ctx.fillRect(px + 20, py + 1, 2, 5);
        ctx.fillStyle = '#F2C94C';
        ctx.fillRect(px, py, 19, 7);
        ctx.fillRect(px + 19, py + 2, 2, 3);
        // Tiny pixel letters "TIP" in dark ink
        ctx.fillStyle = '#1B1411';
        // T
        ctx.fillRect(px + 2, py + 1, 5, 1);
        ctx.fillRect(px + 4, py + 2, 1, 4);
        // I
        ctx.fillRect(px + 8, py + 1, 3, 1);
        ctx.fillRect(px + 9, py + 2, 1, 3);
        ctx.fillRect(px + 8, py + 5, 3, 1);
        // P
        ctx.fillRect(px + 12, py + 1, 1, 5);
        ctx.fillRect(px + 13, py + 1, 3, 1);
        ctx.fillRect(px + 15, py + 2, 1, 1);
        ctx.fillRect(px + 13, py + 3, 3, 1);
      }

      // Stumble alert badge above jockey (suppressed if a bell popup is already showing on this horse)
      const activePopup = opts.isRacing ? opts.crowdPopups?.[horse.id] : undefined;
      const showPopup = Boolean(activePopup && activePopup.untilTick > tick);

      if ((isStumbling && !showPopup) || isBellCutIn) {
        ctx.fillStyle = '#1B1411';
        ctx.fillRect(screenX + 20, screenY - 7, 5, 7);
        ctx.fillStyle = '#E9C46A';
        ctx.fillRect(screenX + 22, screenY - 6, 1, 3);
        ctx.fillRect(screenX + 22, screenY - 2, 1, 1);
      }

      // Crowd-moment pixel-art popup (bell ring or carrot surge) floating above the horse for ~1s
      if (showPopup && activePopup) {
        const age = Math.max(0, tick - activePopup.startTick);
        const ageInt = Math.floor(age);
        const rise = Math.min(5, Math.floor(age * 0.9));
        const bob = age > 5 ? Math.round(Math.sin(age * 0.45)) : 0;
        const shakeX = activePopup.kind === 'bell' && age < 16 ? (ageInt % 2 === 0 ? -1 : 1) : 0;
        const bx = screenX + 15 + shakeX;
        const by = Math.max(4, screenY - 12 - rise + bob);

        // Dark-outlined parchment pill backdrop
        ctx.fillStyle = '#1B1411';
        ctx.fillRect(bx - 1, by, 13, 11);
        ctx.fillRect(bx, by - 1, 11, 13);
        ctx.fillStyle = activePopup.kind === 'bell' ? '#FFF2C6' : '#EAFCE9';
        ctx.fillRect(bx, by, 11, 11);

        if (activePopup.kind === 'bell') {
          // Pixel-art brass bell
          ctx.fillStyle = '#8C5B12';
          ctx.fillRect(bx + 4, by + 1, 3, 1);
          ctx.fillStyle = '#E6A82E';
          ctx.fillRect(bx + 3, by + 2, 5, 2);
          ctx.fillRect(bx + 2, by + 4, 7, 3);
          ctx.fillStyle = '#FFE27A';
          ctx.fillRect(bx + 4, by + 3, 2, 3);
          ctx.fillStyle = '#8C5B12';
          ctx.fillRect(bx + 2, by + 7, 7, 1);
          ctx.fillStyle = '#1B1411';
          ctx.fillRect(bx + 5, by + 8, 1, 2);
          // Animated ring wave ticks on sides
          if (age % 4 < 2) {
            ctx.fillStyle = '#D9432E';
            ctx.fillRect(bx - 3, by + 3, 1, 3);
            ctx.fillRect(bx + 13, by + 3, 1, 3);
          }
        } else {
          // Pixel-art crisp carrot + leafy green top
          ctx.fillStyle = '#2E8B42';
          ctx.fillRect(bx + 6, by + 1, 3, 2);
          ctx.fillRect(bx + 7, by + 3, 2, 1);
          ctx.fillStyle = '#F27D24';
          ctx.fillRect(bx + 4, by + 3, 4, 3);
          ctx.fillRect(bx + 3, by + 5, 4, 3);
          ctx.fillRect(bx + 2, by + 7, 3, 2);
          ctx.fillStyle = '#FFB366';
          ctx.fillRect(bx + 5, by + 4, 2, 1);
          ctx.fillStyle = '#C85012';
          ctx.fillRect(bx + 2, by + 9, 2, 1);
          // Upward speed sparkle above carrot
          if (age % 4 < 2) {
            ctx.fillStyle = '#3DDC97';
            ctx.fillRect(bx + 1, by + 2, 1, 2);
            ctx.fillRect(bx + 12, by + 1, 1, 2);
          }
        }
      }
    }

    // Off-screen lagging horse silk tags on left edge (tipped horse highlighted in gold)
    for (const lag of offscreenLeft) {
      const ly = TRACK_TOP + lag.lane * LANE_H + 6;
      const isTip = this.tipHorseId !== null && this.tipHorseId > 0 && lag.id === this.tipHorseId;
      if (isTip) {
        ctx.fillStyle = '#F2C94C';
        ctx.fillRect(1, ly - 1, 15, 11);
      }
      ctx.fillStyle = '#1B1411';
      ctx.fillRect(2, ly, isTip ? 13 : 11, 9);
      ctx.fillStyle = lag.silk;
      ctx.fillRect(3, ly + 1, isTip ? 11 : 9, 7);
      drawTinyDigit(ctx, lag.id, isTip ? 7 : 6, ly + 2, '#FFFFFF', 1);
    }

    // 10. Foreground White Rail + Lush Turf / Snow / Night Verge (Parallax 1.05x, Y = 224..233)
    this.drawForegroundRail(ctx, camX, track);

    // 11. Weather & Night Lighting Atmosphere Overlay
    if (track === 'muddy') {
      this.drawRainOverlay(ctx, tick);
    } else if (track === 'snow') {
      this.drawSnowOverlay(ctx, tick);
    } else if (track === 'night') {
      this.drawNightWarmOverlay(ctx, camX, tick);
    }

    // 11B. Official Slit-Camera Red Mirror Wire sweeping cleanly down the checkered finish line on PHOTO freeze
    if (opts.showPhotoWire) {
      const fx = Math.round(FINISH_WORLD_X - camX);
      const sweep = Math.max(0, Math.min(1, opts.wireSweepProgress ?? 1));
      const wireH = Math.round(CANVAS_H * sweep);
      // Soft crimson glow halo + crisp 1.5px slit-camera mirror wire + white specular edge
      ctx.fillStyle = 'rgba(230, 46, 46, 0.28)';
      ctx.fillRect(fx - 1, 0, 5, wireH);
      ctx.fillStyle = 'rgba(230, 40, 40, 0.96)';
      ctx.fillRect(fx, 0, 2, wireH);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(fx + 2, 0, 1, wireH);
      if (sweep < 0.99) {
        ctx.fillStyle = 'rgba(255, 240, 220, 0.95)';
        ctx.fillRect(fx - 3, Math.max(0, wireH - 2), 9, 2);
      }
    }

    ctx.restore();

    // Subtle dim overlay when the Broadcast Close-Up Inset Card is active
    if ((opts.dimOverlay ?? 0) > 0.01) {
      ctx.save();
      ctx.scale(dprScale, dprScale);
      ctx.fillStyle = `rgba(14, 12, 10, ${Math.min(0.45, opts.dimOverlay ?? 0).toFixed(3)})`;
      ctx.fillRect(0, 0, this.viewW, viewH);
      ctx.restore();
    }

    // 11C. Crisp cinematic letterbox bars & subtle motion streaks during slow-mo stretch / cut-ins
    const drama = Math.max(0, Math.min(1, opts.dramaIntensity ?? 0));
    if (drama > 0.04) {
      ctx.save();
      ctx.scale(dprScale, dprScale);
      const barH = Math.round(drama * 9);
      if (barH > 0) {
        ctx.fillStyle = 'rgba(14, 12, 10, 0.88)';
        ctx.fillRect(0, 0, this.viewW, barH);
        ctx.fillRect(0, viewH - 7 - barH, this.viewW, barH);
        if (opts.showSlowMoBug && barH >= 6) {
          ctx.fillStyle = '#E63946';
          ctx.fillRect(6, 2, 3, 3);
          ctx.fillStyle = '#F2C94C';
          ctx.font = 'bold 6px monospace';
          ctx.fillText('SLOW-MO', 11, 6);
        }
      }
      ctx.fillStyle = `rgba(255, 248, 224, ${(drama * 0.2).toFixed(3)})`;
      for (let i = 0; i < 6; i++) {
        const yBand = i < 3 ? barH + 5 + i * 8 : viewH - 14 - barH - (i - 3) * 8;
        const len = 16 + ((i * 11) % 22);
        const speed = 14 + (i % 3) * 5;
        const sx = (((i * 73) - animTick * speed) % (this.viewW + len) + (this.viewW + len)) % (this.viewW + len) - len;
        ctx.fillRect(Math.round(sx), yBand, len, 1);
      }
      ctx.restore();
    }

    // 11D. Direct-canvas optical white strobe flash on PHOTO capture (always visible even under reduced-motion)
    const flash = Math.max(0, Math.min(1, opts.flashIntensity ?? 0));
    if (flash > 0.01) {
      ctx.save();
      ctx.scale(dprScale, dprScale);
      ctx.fillStyle = `rgba(255, 255, 255, ${flash.toFixed(3)})`;
      ctx.fillRect(0, 0, this.viewW, viewH);
      ctx.restore();
    }

    // 12. Native Pixel Progress Radar Bar (pinned to bottom 7px of active canvas height)
    ctx.save();
    ctx.scale(dprScale, dprScale);
    this.drawProgressRadar(ctx, positions, viewH);
    ctx.restore();
  }

  private drawSky(ctx: CanvasRenderingContext2D, camX: number, tick: number, track: VisualTrack) {
    const bands =
      track === 'muddy'
        ? ['#4A5561', '#5D6975', '#737F8A', '#8A949C']
        : track === 'snow'
          ? ['#889DB2', '#A3B5C7', '#C0CEDC', '#DAE3EC']
          : track === 'night'
            ? ['#090E1F', '#0F172E', '#162140', '#202D50']
            : ['#7FA3BD', '#9BB8CC', '#C2D4D4', '#E5DFC8'];

    const bandH = 8;
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(0, i * bandH, this.viewW, bandH);
    }

    if (track === 'night') {
      // Subtle twinkling night stars
      for (const st of this.stars) {
        const sx = ((st.x - Math.round(camX * 0.02)) % this.viewW + this.viewW) % this.viewW;
        const twinkle = Math.sin(tick * 0.14 + st.phase);
        if (twinkle < -0.55) continue;
        ctx.fillStyle = st.bright && twinkle > 0.35 ? '#FFF5D6' : 'rgba(220, 232, 255, 0.65)';
        ctx.fillRect(sx, st.y, 1, 1);
      }

      // Warm pale crescent moon in the upper-right sky
      const mx = Math.round(this.viewW * 0.84) - Math.round(camX * 0.015);
      const my = 6;
      const moonHalo = ctx.createRadialGradient(mx + 4, my + 4, 2, mx + 4, my + 4, 18);
      moonHalo.addColorStop(0, 'rgba(255, 240, 194, 0.22)');
      moonHalo.addColorStop(1, 'rgba(255, 240, 194, 0)');
      ctx.fillStyle = moonHalo;
      ctx.fillRect(mx - 14, my - 14, 36, 36);

      ctx.fillStyle = '#FFF4CC';
      ctx.fillRect(mx + 2, my, 4, 1);
      ctx.fillRect(mx + 1, my + 1, 3, 1);
      ctx.fillRect(mx, my + 2, 3, 4);
      ctx.fillRect(mx + 1, my + 6, 3, 1);
      ctx.fillRect(mx + 2, my + 7, 5, 1);
      ctx.fillRect(mx + 5, my + 6, 2, 1);
    }

    // Slow drifting pixel cumulus clouds (parallax 0.06x)
    const cloudOffset = Math.round(camX * 0.06 + tick * 0.08);
    const cloudFill =
      track === 'muddy'
        ? '#6C7782'
        : track === 'snow'
          ? '#F1F6FA'
          : track === 'night'
            ? '#1C2847'
            : '#FBF7EE';
    const cloudShadow =
      track === 'muddy'
        ? '#4F5A66'
        : track === 'snow'
          ? '#BCCAD8'
          : track === 'night'
            ? '#2E3245'
            : '#D9DEC8';

    for (let i = 0; i < 6; i++) {
      const cx = ((i * 96 - cloudOffset) % (this.viewW + 96) + (this.viewW + 96)) % (this.viewW + 96) - 48;
      const cy = 4 + (i % 2) * 6;
      ctx.fillStyle = cloudShadow;
      ctx.fillRect(cx + 2, cy + 5, 32, 3);
      ctx.fillStyle = cloudFill;
      ctx.fillRect(cx + 4, cy + 2, 26, 4);
      ctx.fillRect(cx + 9, cy, 14, 3);
      ctx.fillRect(cx + 1, cy + 4, 32, 2);
      // Faint warm amber stadium under-glow on night clouds
      if (track === 'night') {
        ctx.fillStyle = 'rgba(255, 188, 92, 0.12)';
        ctx.fillRect(cx + 4, cy + 6, 26, 1);
      }
    }
  }

  private drawCountryside(ctx: CanvasRenderingContext2D, camX: number, track: VisualTrack) {
    const hillScroll = Math.round(camX * 0.16);
    const hillFar =
      track === 'muddy'
        ? '#445448'
        : track === 'snow'
          ? '#C8D6E2'
          : track === 'night'
            ? '#131E29'
            : '#6A8A58';
    const hillNear =
      track === 'muddy'
        ? '#354539'
        : track === 'snow'
          ? '#B1C2D2'
          : track === 'night'
            ? '#0D161F'
            : '#4E7041';
    const treeDark =
      track === 'muddy'
        ? '#263329'
        : track === 'snow'
          ? '#223B32'
          : track === 'night'
            ? '#081017'
            : '#32522B';
    const treeLight =
      track === 'muddy'
        ? '#384A3C'
        : track === 'snow'
          ? '#35594B'
          : track === 'night'
            ? '#12202A'
            : '#4A733E';

    // Gentle stepped pixel hills
    for (let x = 0; x < this.viewW; x += 4) {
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
      if (tx < -12 || tx > this.viewW + 12) continue;
      if (i % 3 === 0) {
        // Tall slender cypress / evergreen pine
        ctx.fillStyle = treeDark;
        ctx.fillRect(tx + 2, 20, 3, 16);
        ctx.fillRect(tx + 1, 23, 5, 11);
        ctx.fillStyle = treeLight;
        ctx.fillRect(tx + 2, 22, 2, 10);
        if (track === 'snow') {
          ctx.fillStyle = '#F2F7FC';
          ctx.fillRect(tx + 2, 20, 3, 2);
          ctx.fillRect(tx + 1, 24, 5, 1);
        }
      } else {
        // Rounded oak tree
        ctx.fillStyle = treeDark;
        ctx.fillRect(tx, 25, 10, 9);
        ctx.fillRect(tx + 2, 22, 6, 4);
        ctx.fillStyle = treeLight;
        ctx.fillRect(tx + 1, 24, 6, 4);
        if (track === 'snow') {
          ctx.fillStyle = '#F2F7FC';
          ctx.fillRect(tx + 2, 22, 6, 2);
          ctx.fillRect(tx, 25, 9, 1);
        }
      }
    }
  }

  private drawGrandstandAndCrowd(
    ctx: CanvasRenderingContext2D,
    camX: number,
    tick: number,
    track: VisualTrack,
    isLoud: boolean,
    isRacing: boolean,
    focusWorldX: number
  ) {
    const standCam = Math.round(camX * 0.55);
    const isNight = track === 'night';
    const isSnow = track === 'snow';
    const isMuddy = track === 'muddy';

    // 1. Dark recessed timber stand interior (Y = 44..76)
    ctx.fillStyle = isNight ? '#17120E' : '#2A221C';
    ctx.fillRect(0, 44, this.viewW, 32);

    // Tiered wooden bleacher benches
    ctx.fillStyle = isNight ? '#261E16' : '#3D3127';
    ctx.fillRect(0, 52, this.viewW, 2);
    ctx.fillRect(0, 61, this.viewW, 2);
    ctx.fillRect(0, 70, this.viewW, 2);

    // Warm ambient lantern wash inside the covered grandstand at night
    if (isNight) {
      const standGlow = ctx.createLinearGradient(0, 44, 0, 76);
      standGlow.addColorStop(0, 'rgba(255, 186, 78, 0.24)');
      standGlow.addColorStop(0.55, 'rgba(255, 162, 56, 0.11)');
      standGlow.addColorStop(1, 'rgba(255, 140, 38, 0.03)');
      ctx.fillStyle = standGlow;
      ctx.fillRect(0, 44, this.viewW, 32);
    }

    // 2. Vintage Tote Clock Tower (stands prominently around mid-course & finish)
    const towerPositions = [180, 620, 980];
    for (const twx of towerPositions) {
      const tx = twx - standCam;
      if (tx < -44 || tx > this.viewW + 44) continue;
      // Soft warm glow behind illuminated night tote tower
      if (isNight) {
        const tGlow = ctx.createRadialGradient(tx + 20, 26, 4, tx + 20, 26, 30);
        tGlow.addColorStop(0, 'rgba(255, 204, 102, 0.34)');
        tGlow.addColorStop(1, 'rgba(255, 174, 66, 0)');
        ctx.fillStyle = tGlow;
        ctx.fillRect(tx - 12, 0, 64, 54);
      }

      // Timber gable roof
      ctx.fillStyle = isNight ? '#17120E' : '#241C16';
      ctx.fillRect(tx + 2, 16, 36, 18);
      ctx.fillStyle = isNight ? '#5C1E19' : '#962E24';
      ctx.fillRect(tx, 14, 40, 4);
      ctx.fillRect(tx + 5, 11, 30, 3);
      ctx.fillRect(tx + 12, 8, 16, 3);

      // Snow cap on tote tower roof
      if (isSnow) {
        ctx.fillStyle = '#F4F9FD';
        ctx.fillRect(tx + 12, 7, 16, 2);
        ctx.fillRect(tx + 5, 10, 30, 2);
        ctx.fillRect(tx, 13, 40, 2);
      }

      // Cream trim & clock / tote display
      ctx.fillStyle = isNight ? '#D9C298' : '#E8DFC8';
      ctx.fillRect(tx + 4, 19, 32, 14);
      ctx.fillStyle = isNight ? '#241C12' : '#1C1915';
      ctx.fillRect(tx + 6, 21, 28, 10);
      // Gold tote accents & day number (bright warm backlit at night)
      ctx.fillStyle = isNight ? '#FFD46B' : '#D9A638';
      ctx.fillRect(tx + 8, 23, 10, 2);
      ctx.fillRect(tx + 8, 27, 14, 2);
      drawTinyDigit(ctx, this.day % 10 || 1, tx + 27, 23, isNight ? '#FFF8DB' : '#FBF7EE', 1);
    }

    // 3. Striped Vintage Awning Canopy (Y = 34..45)
    const stripeW = 8;
    const firstStripe = Math.floor(standCam / stripeW) - 1;
    const numStripes = Math.ceil(this.viewW / stripeW) + 3;

    // Roof cornice shadow
    ctx.fillStyle = isNight ? '#0D0B0A' : '#1F1914';
    ctx.fillRect(0, 33, this.viewW, 2);

    for (let i = 0; i < numStripes; i++) {
      const si = firstStripe + i;
      const sx = si * stripeW - standCam;
      const isAlt = ((si % 2) + 2) % 2 === 0;
      const topCol = isNight
        ? isAlt ? '#8C8170' : '#1D3624'
        : isAlt ? '#F4EEE0' : '#2D5939';
      const botCol = isNight
        ? isAlt ? '#6B6050' : '#142619'
        : isAlt ? '#DBD2BE' : '#1F4028';

      ctx.fillStyle = topCol;
      ctx.fillRect(sx, 35, stripeW, 7);
      // Scalloped awning valance
      ctx.fillStyle = botCol;
      ctx.fillRect(sx + 1, 42, stripeW - 2, 2);
      ctx.fillRect(sx + 2, 44, stripeW - 4, 1);
    }

    // Thick winter snow drift resting along the awning roofline
    if (isSnow) {
      ctx.fillStyle = '#F5FAFE';
      ctx.fillRect(0, 33, this.viewW, 3);
      ctx.fillStyle = '#D5E3EE';
      ctx.fillRect(0, 36, this.viewW, 1);
      for (let ix = -(standCam % 14); ix < this.viewW; ix += 14) {
        ctx.fillStyle = '#E8F2FA';
        ctx.fillRect(ix + 2, 37, 2, 2);
        ctx.fillRect(ix + 9, 37, 1, 2);
      }
    }

    // 4. Fluttering Roof Pennants (Y = 26..34)
    const flagSpacing = 44;
    const firstFlag = Math.floor(standCam / flagSpacing) - 1;
    const flagColors = isNight
      ? ['#9E2C2C', '#C4912F', '#325A7A', '#CFC3AB']
      : ['#C83232', '#D9A638', '#3B6E94', '#F4EEE0'];
    const wave = Math.floor(tick / 6) % 2;

    for (let i = 0; i < Math.ceil(this.viewW / flagSpacing) + 3; i++) {
      const fi = firstFlag + i;
      const fx = fi * flagSpacing - standCam;
      // Pole
      ctx.fillStyle = '#4A3D32';
      ctx.fillRect(fx, 25, 1, 9);
      ctx.fillStyle = isNight ? '#FFD270' : '#D9A638';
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
      if (sx < -8 || sx > this.viewW + 8) continue;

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
        ctx.fillRect(sx, py, 6, 1);
        ctx.fillRect(sx + 1, py - 1, 4, 1);
      } else if (sp.hatStyle === 1) {
        ctx.fillRect(sx + 1, py, 5, 1);
        ctx.fillRect(sx + 1, py - 1, 3, 1);
      } else {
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

    // Subtle warm shade + live camera flashes in the stands at night
    if (isNight) {
      ctx.fillStyle = 'rgba(20, 12, 6, 0.22)';
      ctx.fillRect(0, 44, this.viewW, 32);

      // Warm hanging string lanterns strung across the grandstand awning underside!
      const lanternStep = 22;
      const firstLantern = Math.floor(standCam / lanternStep) - 1;
      for (let i = 0; i < Math.ceil(this.viewW / lanternStep) + 3; i++) {
        const lx = (firstLantern + i) * lanternStep - standCam;
        const ly = 45 + (i % 2);
        // Warm soft glow halo
        const lg = ctx.createRadialGradient(lx + 1, ly + 1, 1, lx + 1, ly + 1, 12);
        lg.addColorStop(0, 'rgba(255, 224, 138, 0.55)');
        lg.addColorStop(0.45, 'rgba(255, 172, 62, 0.20)');
        lg.addColorStop(1, 'rgba(255, 146, 36, 0)');
        ctx.fillStyle = lg;
        ctx.fillRect(lx - 11, ly - 9, 24, 24);
        // Glowing tungsten bulb
        ctx.fillStyle = '#FFB647';
        ctx.fillRect(lx, ly, 3, 3);
        ctx.fillStyle = '#FFF7D6';
        ctx.fillRect(lx + 1, ly + 1, 1, 1);
      }

      // Occasional cheering spectator camera flashes during night races
      if (isRacing) {
        const flashSlot = Math.floor(tick / 7);
        for (let f = 0; f < 2; f++) {
          const hash = (flashSlot * 73 + f * 197) % 1000;
          const fx = (hash * 3) % this.viewW;
          const fy = 49 + (hash % 21);
          if ((tick + f * 3) % 7 < 2) {
            ctx.fillStyle = 'rgba(255, 250, 224, 0.9)';
            ctx.fillRect(fx, fy, 2, 2);
            ctx.fillStyle = 'rgba(255, 232, 168, 0.45)';
            ctx.fillRect(fx - 1, fy, 4, 2);
            ctx.fillRect(fx, fy - 1, 2, 4);
          }
        }
      }
    }

    // 6. Wrought-iron structural columns every 88px (drawn over crowd for authentic depth)
    const bayW = 88;
    const firstBay = Math.floor(standCam / bayW) - 1;
    for (let i = 0; i < Math.ceil(this.viewW / bayW) + 3; i++) {
      const px = (firstBay + i) * bayW - standCam;
      ctx.fillStyle = isNight ? '#120F0D' : '#1E1A16';
      ctx.fillRect(px, 44, 3, 33);
      ctx.fillStyle = isNight ? '#5C4A32' : '#4A433B';
      ctx.fillRect(px + 1, 44, 1, 33);
    }

    // 7. Trackside Boxwood Hedge & Flower Boxes (Y = 76..82)
    ctx.fillStyle = isNight ? '#142619' : isSnow ? '#2D483F' : isMuddy ? '#233D22' : '#2D5429';
    ctx.fillRect(0, 76, this.viewW, 6);
    ctx.fillStyle = isNight ? '#1F3A25' : isSnow ? '#426358' : isMuddy ? '#325230' : '#42733C';
    for (let hx = -(standCam % 6); hx < this.viewW; hx += 6) {
      ctx.fillRect(hx, 76, 4, 2);
      ctx.fillRect(hx + 2, 78, 3, 2);
    }
    if (isSnow) {
      // Frosted snow dusting along boxwood tops
      ctx.fillStyle = '#EFF6FC';
      for (let sx = -(standCam % 10); sx < this.viewW; sx += 10) {
        ctx.fillRect(sx + 1, 76, 6, 2);
      }
    } else {
      // Tiny marigolds & crimson blooms in the hedge
      for (let fx = -(standCam % 18); fx < this.viewW; fx += 18) {
        ctx.fillStyle = isNight ? '#E6B245' : '#D9A638';
        ctx.fillRect(fx + 3, 78, 2, 1);
        ctx.fillStyle = isNight ? '#9E2B2B' : '#C83232';
        ctx.fillRect(fx + 11, 79, 2, 1);
      }
    }
  }

  /**
   * Tall stadium floodlight pylon towers along the backstretch with blazing warm
   * tungsten/amber lamp banks and volumetric downward light cones.
   */
  private drawNightFloodlightTowers(ctx: CanvasRenderingContext2D, camX: number, tick: number) {
    for (let idx = 0; idx < FLOODLIGHT_WORLD_XS.length; idx++) {
      const tx = Math.round(FLOODLIGHT_WORLD_XS[idx] - camX);
      if (tx < -90 || tx > this.viewW + 90) continue;

      // Subtle warm voltage shimmer
      const shimmer = 0.96 + Math.sin(tick * 0.08 + idx * 1.9) * 0.04;

      // 1. Volumetric downward warm amber stadium light cone (lamp head -> track verge)
      const coneGrad = ctx.createLinearGradient(tx, 10, tx, 96);
      coneGrad.addColorStop(0, `rgba(255, 224, 146, ${(0.34 * shimmer).toFixed(3)})`);
      coneGrad.addColorStop(0.42, `rgba(255, 192, 92, ${(0.17 * shimmer).toFixed(3)})`);
      coneGrad.addColorStop(1, 'rgba(255, 162, 56, 0.02)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(tx - 10, 12);
      ctx.lineTo(tx + 10, 12);
      ctx.lineTo(tx + 76, 94);
      ctx.lineTo(tx - 76, 94);
      ctx.closePath();
      ctx.fill();

      // 2. Steel lattice mast rising behind the top rail
      ctx.fillStyle = '#19202B';
      ctx.fillRect(tx - 2, 12, 4, 72);
      ctx.fillStyle = '#3B4659';
      ctx.fillRect(tx - 1, 12, 1, 72);
      // Warm light edge catch on steel mast
      ctx.fillStyle = '#7A684C';
      ctx.fillRect(tx + 1, 14, 1, 24);
      // Cross-bracing struts
      ctx.fillStyle = '#2B3442';
      for (let by = 18; by < 78; by += 10) {
        ctx.fillRect(tx - 3, by, 6, 1);
      }

      // 3. Stadium lamp crossarm housing
      ctx.fillStyle = '#151A22';
      ctx.fillRect(tx - 11, 5, 22, 7);
      ctx.fillStyle = '#4B5566';
      ctx.fillRect(tx - 10, 5, 20, 1);

      // 4. Outer warm bloom halo around the blazing lamp bank
      const halo = ctx.createRadialGradient(tx, 9, 2, tx, 9, 34);
      halo.addColorStop(0, `rgba(255, 240, 186, ${(0.62 * shimmer).toFixed(3)})`);
      halo.addColorStop(0.35, `rgba(255, 194, 88, ${(0.28 * shimmer).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(255, 156, 44, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(tx - 34, -24, 68, 68);

      // 5. Individual crisp glowing warm tungsten bulbs (5 lamps)
      for (let b = -8; b <= 8; b += 4) {
        ctx.fillStyle = '#FFC65C';
        ctx.fillRect(tx + b - 1, 7, 3, 4);
        ctx.fillStyle = '#FFFBE6';
        ctx.fillRect(tx + b, 8, 1, 2);
      }
    }
  }

  private drawTopRailAndMarkers(ctx: CanvasRenderingContext2D, camX: number, track: VisualTrack) {
    const isSnow = track === 'snow';
    const isNight = track === 'night';

    // Grass / snow / moonlit verge strip under top rail
    ctx.fillStyle = isSnow ? '#C9D8E5' : isNight ? '#192B1B' : '#385E33';
    ctx.fillRect(0, 82, this.viewW, 6);
    if (isSnow) {
      ctx.fillStyle = '#ECF4FA';
      ctx.fillRect(0, 82, this.viewW, 2);
    }

    // Top rail posts every 28px
    const postStep = 28;
    const firstPost = Math.floor(camX / postStep) - 1;
    for (let i = 0; i < Math.ceil(this.viewW / postStep) + 3; i++) {
      const px = (firstPost + i) * postStep - camX;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(px + 1, 88, 3, 2);
      ctx.fillStyle = isNight ? '#9E9382' : '#D4CCB8';
      ctx.fillRect(px, 82, 2, 6);
    }

    // Continuous white horizontal rail beam
    ctx.fillStyle = isSnow ? '#FFFFFF' : isNight ? '#DED3BA' : '#FAF6EC';
    ctx.fillRect(0, 82, this.viewW, 2);
    ctx.fillStyle = isSnow ? '#B4C6D6' : isNight ? '#877B68' : '#C9C0AC';
    ctx.fillRect(0, 84, this.viewW, 1);

    // Warm trackside iron post lanterns along the top rail at night
    if (isNight) {
      const lampStep = 112;
      const firstLamp = Math.floor(camX / lampStep) - 1;
      for (let i = 0; i < Math.ceil(this.viewW / lampStep) + 3; i++) {
        const lx = (firstLamp + i) * lampStep - camX + 14;
        if (lx < -24 || lx > this.viewW + 24) continue;
        // Post
        ctx.fillStyle = '#1D222B';
        ctx.fillRect(lx, 73, 2, 11);
        ctx.fillStyle = '#4B5566';
        ctx.fillRect(lx - 1, 72, 4, 2);
        // Warm amber lantern glow
        const lg = ctx.createRadialGradient(lx + 1, 75, 1, lx + 1, 75, 16);
        lg.addColorStop(0, 'rgba(255, 224, 138, 0.58)');
        lg.addColorStop(0.5, 'rgba(255, 168, 54, 0.20)');
        lg.addColorStop(1, 'rgba(255, 140, 32, 0)');
        ctx.fillStyle = lg;
        ctx.fillRect(lx - 15, 59, 32, 32);
        // Glowing glass lantern
        ctx.fillStyle = '#FFB84D';
        ctx.fillRect(lx, 74, 2, 3);
        ctx.fillStyle = '#FFF9DE';
        ctx.fillRect(lx, 75, 2, 1);
      }
    }

    // Small phase-start rail ticks when replay.phases is available (U5)
    for (const pPos of this.phasePositions) {
      const px = Math.round(START_WORLD_X + (pPos / 1000) * RUN_WORLD_DIST - camX);
      if (px < -4 || px > this.viewW + 4) continue;
      ctx.fillStyle = '#E2B448';
      ctx.fillRect(px, 80, 2, 5);
    }

    // Real distance posts (3f, 2f, 1f to go) above top rail so they never cover horse numbers (U5)
    const posts = distancePostsFor(this.conditions.dist);
    for (const post of posts) {
      const mx = Math.round(START_WORLD_X + (post.position / 1000) * RUN_WORLD_DIST - camX);
      if (mx < -16 || mx > this.viewW + 16) continue;
      const isFinal = post.furlongsOut === 1;
      // Red & white striped furlong pole (stops at rail Y=86, above TRACK_TOP=88)
      ctx.fillStyle = '#FAF6EC';
      ctx.fillRect(mx, 72, 2, 14);
      ctx.fillStyle = '#C83232';
      ctx.fillRect(mx, 74, 2, 3);
      ctx.fillRect(mx, 80, 2, 3);
      // Crisp lollipop board ("3F", "2F", "1F")
      ctx.fillStyle = '#1B1411';
      ctx.fillRect(mx - 5, 65, 13, 8);
      ctx.fillStyle = isFinal ? '#C83232' : '#FAF6EC';
      ctx.fillRect(mx - 4, 66, 11, 6);
      const fg = isFinal ? '#FFFFFF' : '#1B1411';
      drawTinyDigit(ctx, post.furlongsOut, mx - 3, 66, fg, 1);
      // Tiny pixel letter "f" next to digit
      ctx.fillStyle = fg;
      ctx.fillRect(mx + 2, 67, 3, 1);
      ctx.fillRect(mx + 2, 68, 1, 3);
      ctx.fillRect(mx + 2, 69, 2, 1);
    }
  }

  private drawTrackSurface(ctx: CanvasRenderingContext2D, camX: number, track: VisualTrack) {
    const isMuddy = track === 'muddy';
    const isSnow = track === 'snow';
    const isNight = track === 'night';

    // 1. Alternating groomed lane bands
    for (let i = 0; i < 6; i++) {
      const ly = TRACK_TOP + i * LANE_H;
      if (isMuddy) {
        ctx.fillStyle = i % 2 === 0 ? '#694E35' : '#5F462F';
      } else if (isSnow) {
        ctx.fillStyle = i % 2 === 0 ? '#DDE7F0' : '#D2DEE9';
      } else if (isNight) {
        ctx.fillStyle = i % 2 === 0 ? '#554130' : '#4D3B2B';
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#BC9261' : '#B38858';
      }
      ctx.fillRect(0, ly, this.viewW, LANE_H);

      // Subtle groomed lane separator furrow
      if (i > 0) {
        ctx.fillStyle = isMuddy
          ? '#4D3825'
          : isSnow
            ? '#AEBFD0'
            : isNight
              ? '#392B1E'
              : '#9B7346';
        ctx.fillRect(0, ly, this.viewW, 1);
      }
    }

    // 2. Dirt pebbles / snow ruts scrolling cleanly
    const speckDark = isMuddy
      ? '#4A3522'
      : isSnow
        ? '#B3C3D4'
        : isNight
          ? '#3B2C1F'
          : '#966E42';
    const speckLight = isMuddy
      ? '#7D6044'
      : isSnow
        ? '#F7FBFF'
        : isNight
          ? '#6E553D'
          : '#CFA878';
    for (const sp of this.specks) {
      const sx = sp.x - camX;
      if (sx < -6 || sx > this.viewW + 6) continue;
      ctx.fillStyle = sp.dark ? speckDark : speckLight;
      ctx.fillRect(sx, sp.y, sp.w, 1);
    }

    // 3. Track-specific surface textures
    if (isMuddy) {
      for (const p of this.puddles) {
        const px = p.x - camX;
        if (px < -p.w - 4 || px > this.viewW + 4) continue;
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
    } else if (isSnow) {
      // Frosted snowdrifts & icy crystalline patches across lanes
      for (const p of this.puddles) {
        const px = p.x - camX;
        if (px < -p.w - 4 || px > this.viewW + 4) continue;
        const py = TRACK_TOP + p.lane * LANE_H + p.yOff;
        ctx.fillStyle = '#C2D3E3';
        ctx.fillRect(px + 1, py, p.w - 2, p.h);
        ctx.fillStyle = '#F5FAFF';
        ctx.fillRect(px + 3, py + 1, Math.max(4, Math.floor(p.w * 0.55)), Math.max(1, p.h - 2));
      }
      for (let i = 0; i < 6; i++) {
        const ly = TRACK_TOP + i * LANE_H;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.fillRect(0, ly + 5, this.viewW, 2);
        ctx.fillStyle = 'rgba(120, 148, 176, 0.14)';
        ctx.fillRect(0, ly + 16, this.viewW, 2);
      }
    } else if (isNight) {
      // Subtle groomed dirt lines + rich warm golden stadium floodlight pools on the track!
      for (let i = 0; i < 6; i++) {
        const ly = TRACK_TOP + i * LANE_H;
        ctx.fillStyle = 'rgba(255, 214, 140, 0.05)';
        ctx.fillRect(0, ly + 6, this.viewW, 2);
        ctx.fillStyle = 'rgba(24, 15, 8, 0.18)';
        ctx.fillRect(0, ly + 15, this.viewW, 2);
      }

      // Warm elliptical light pools cast directly onto the 6 dirt lanes under each floodlight tower
      ctx.save();
      for (const wx of FLOODLIGHT_WORLD_XS) {
        const tx = Math.round(wx - camX);
        if (tx < -120 || tx > this.viewW + 120) continue;
        ctx.save();
        ctx.translate(tx, TRACK_TOP + LANE_H * 3);
        ctx.scale(1.18, 0.78);
        const pool = ctx.createRadialGradient(0, -14, 6, 0, 0, 96);
        pool.addColorStop(0, 'rgba(255, 214, 128, 0.34)');
        pool.addColorStop(0.45, 'rgba(255, 174, 66, 0.19)');
        pool.addColorStop(0.8, 'rgba(242, 138, 38, 0.06)');
        pool.addColorStop(1, 'rgba(242, 138, 38, 0)');
        ctx.fillStyle = pool;
        ctx.fillRect(-100, -100, 200, 200);
        ctx.restore();
      }
      ctx.restore();
    } else {
      // Subtle groomed dirt harrow tracks & sandy sheen on dry track
      for (let i = 0; i < 6; i++) {
        const ly = TRACK_TOP + i * LANE_H;
        ctx.fillStyle = 'rgba(255, 240, 210, 0.08)';
        ctx.fillRect(0, ly + 6, this.viewW, 2);
        ctx.fillStyle = 'rgba(90, 58, 28, 0.08)';
        ctx.fillRect(0, ly + 15, this.viewW, 2);
      }
    }

  }

  private drawStartingGate(ctx: CanvasRenderingContext2D, camX: number, gatesOpen: boolean) {
    const gx = START_WORLD_X - camX;
    if (gx < -40 || gx > this.viewW + 30) return;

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
    if (fx < -24 || fx > this.viewW + 24) return;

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

  private drawForegroundRail(ctx: CanvasRenderingContext2D, camX: number, track: VisualTrack) {
    const railY = TRACK_TOP + LANE_H * 6; // 226
    const isSnow = track === 'snow';
    const isNight = track === 'night';

    // Lush emerald / frosted snow / moonlit turf verge
    ctx.fillStyle = isSnow ? '#C4D4E2' : isNight ? '#162618' : '#365C30';
    ctx.fillRect(0, railY, this.viewW, 8);
    ctx.fillStyle = isSnow ? '#EDF5FC' : isNight ? '#243D26' : '#4B7A42';
    for (let gx = -(Math.round(camX * 1.04) % 8); gx < this.viewW; gx += 8) {
      ctx.fillRect(gx, railY + 2, 3, 1);
      ctx.fillRect(gx + 4, railY + 5, 3, 1);
    }

    // Foreground fast-moving white rail posts (1.04x parallax for extra speed!)
    const fgCam = Math.round(camX * 1.04);
    const postStep = 32;
    const firstPost = Math.floor(fgCam / postStep) - 1;
    for (let i = 0; i < Math.ceil(this.viewW / postStep) + 3; i++) {
      const px = (firstPost + i) * postStep - fgCam;
      ctx.fillStyle = isNight ? '#8C816F' : '#CFC7B4';
      ctx.fillRect(px, railY - 1, 2, 6);
    }

    // Top white horizontal beam
    ctx.fillStyle = isSnow ? '#FFFFFF' : isNight ? '#D9CEB4' : '#FAF6EC';
    ctx.fillRect(0, railY - 2, this.viewW, 2);
    ctx.fillStyle = isSnow ? '#AEBFD0' : isNight ? '#756A58' : '#B8AF9B';
    ctx.fillRect(0, railY, this.viewW, 1);
  }

  private drawRainOverlay(ctx: CanvasRenderingContext2D, tick: number) {
    ctx.fillStyle = 'rgba(210, 224, 235, 0.32)';
    for (let i = 0; i < 48; i++) {
      const rx = ((i * 37 - tick * 5) % this.viewW + this.viewW) % this.viewW;
      const ry = ((i * 29 + tick * 9) % (CANVAS_H - 10));
      ctx.fillRect(rx, ry, 1, 4);
      ctx.fillRect(rx - 1, ry + 4, 1, 3);
    }
  }

  private drawSnowOverlay(ctx: CanvasRenderingContext2D, tick: number) {
    // Background small drifting snowflakes
    ctx.fillStyle = 'rgba(248, 252, 255, 0.72)';
    for (let i = 0; i < 56; i++) {
      const sway = Math.round(Math.sin(tick * 0.08 + i) * 3);
      const sx = ((i * 41 - tick * 1.3 + sway) % this.viewW + this.viewW) % this.viewW;
      const sy = ((i * 23 + tick * 1.8) % (CANVAS_H - 10));
      ctx.fillRect(Math.round(sx), Math.round(sy), 1, 1);
    }
    // Foreground larger crisp flakes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (let i = 0; i < 24; i++) {
      const sway = Math.round(Math.cos(tick * 0.06 + i * 1.7) * 5);
      const sx = ((i * 59 - tick * 2.4 + sway) % this.viewW + this.viewW) % this.viewW;
      const sy = ((i * 31 + tick * 2.9) % (CANVAS_H - 10));
      ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
    }
  }

  /**
   * Warm night lighting finishing pass: subtle cool-midnight perimeter contrast
   * combined with gentle warm amber rim-light beams and illuminated floating dust
   * motes over the horses & track so the stadium lights feel truly alive.
   */
  private drawNightWarmOverlay(ctx: CanvasRenderingContext2D, camX: number, tick: number) {
    // 1. Subtle deep-night edge framing (keeps night feeling genuinely dark & rich)
    const topVignette = ctx.createLinearGradient(0, 0, 0, 42);
    topVignette.addColorStop(0, 'rgba(6, 10, 26, 0.34)');
    topVignette.addColorStop(1, 'rgba(6, 10, 26, 0)');
    ctx.fillStyle = topVignette;
    ctx.fillRect(0, 0, this.viewW, 42);

    const botVignette = ctx.createLinearGradient(0, 200, 0, 233);
    botVignette.addColorStop(0, 'rgba(8, 12, 24, 0)');
    botVignette.addColorStop(1, 'rgba(8, 12, 24, 0.30)');
    ctx.fillStyle = botVignette;
    ctx.fillRect(0, 200, this.viewW, 33);

    // 2. Soft warm golden spill across horses passing underneath each floodlight cone
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let idx = 0; idx < FLOODLIGHT_WORLD_XS.length; idx++) {
      const tx = Math.round(FLOODLIGHT_WORLD_XS[idx] - camX);
      if (tx < -100 || tx > this.viewW + 100) continue;

      const beam = ctx.createLinearGradient(tx, 10, tx, 215);
      beam.addColorStop(0, 'rgba(255, 218, 134, 0.14)');
      beam.addColorStop(0.55, 'rgba(255, 180, 74, 0.08)');
      beam.addColorStop(1, 'rgba(255, 152, 42, 0.0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(tx - 12, 12);
      ctx.lineTo(tx + 12, 12);
      ctx.lineTo(tx + 96, 215);
      ctx.lineTo(tx - 96, 215);
      ctx.closePath();
      ctx.fill();

      // Tiny glowing golden dust motes floating inside the warm light cone
      for (let m = 0; m < 4; m++) {
        const mx = tx - 30 + ((m * 23 + idx * 17 + Math.round(tick * 0.4)) % 60);
        const my = 32 + ((m * 39 + idx * 29 + Math.round(tick * 0.25)) % 140);
        ctx.fillStyle = 'rgba(255, 232, 168, 0.42)';
        ctx.fillRect(mx, my, 1, 1);
      }
    }
    ctx.restore();
  }

  private drawProgressRadar(ctx: CanvasRenderingContext2D, positions: number[], viewH?: number) {
    const w = this.viewW;
    const barY = (viewH ?? ctx.canvas.height ?? CANVAS_H) - 7;
    ctx.fillStyle = '#1B1814';
    ctx.fillRect(0, barY, w, 7);

    // Inner track groove
    const padL = 12;
    const padR = 12;
    const span = w - padL - padR;
    ctx.fillStyle = '#332D26';
    ctx.fillRect(padL, barY + 3, span, 1);

    // Finish marker tick on right end
    ctx.fillStyle = '#FAF6EC';
    ctx.fillRect(w - padR, barY + 1, 2, 5);

    // Horse silk dots
    for (let i = 0; i < 6; i++) {
      const horse = this.horses[i];
      if (!horse) continue;
      const pal = resolveHorsePalette(horse.id);
      const frac = Math.min(1, Math.max(0, (positions[i] || 0) / 1000));
      const dx = Math.round(padL + frac * (span - 3));
      const dy = barY + 1 + (i % 2);
      ctx.fillStyle = pal ? pal.silk : horse.silk;
      ctx.fillRect(dx, dy, 3, 3);
    }
  }

  /**
   * Captures a dramatic telephoto photo-finish print centered on the checkered wire.
   * For close finishes (<= ~0.5 lengths), automatically frames BOTH 1st and 2nd place:
   *  - Nearby lanes zoom out slightly into a shared single-frame wire crop.
   *  - Wide/opposite-rail duels (e.g. Lane 1 vs Lane 6) render a Stewards' Split-Wire strip
   *    aligning both horses pixel-for-pixel along the exact same checkered finish line.
   */
  public renderPhotoFinishZoom(
    targetCanvas: HTMLCanvasElement,
    positions: number[],
    tick: number,
    winnerId: number,
    stumbleUntil?: Record<number, number>,
    composition: 'desktop' | 'mobile' = 'desktop',
    photoOpts?: { secondId?: number; closeFinish?: boolean }
  ) {
    // Draw at the shape the frame really has on screen, so the print always fills it edge to edge (no black bars,
    // no stretch) on every device. Hidden canvases (size 0) use the default 300x168 / 300x80 shape.
    const scale = 3;
    const baseW = 300;
    const shown = targetCanvas.getBoundingClientRect();
    const fitH = shown.width > 40 && shown.height > 16 ? Math.round((baseW * shown.height) / shown.width) : 0;
    const baseH = fitH ? Math.max(48, Math.min(200, fitH)) : composition === 'mobile' ? 80 : 168;
    // A wide, short frame frames like the mobile print; a taller one like the desktop print.
    composition = baseH < 112 ? 'mobile' : 'desktop';
    const outW = baseW * scale;
    const outH = baseH * scale;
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
    const prevViewW = this.viewW;
    this.viewW = CANVAS_W;

    const camX = Math.round(FINISH_WORLD_X - 286);
    const fx = FINISH_WORLD_X - camX; // 286
    const track = this.visualTrack;
    const isLoud = this.conditions.crowd === 'loud';

    this.drawSky(ctx, camX, tick, track);
    this.drawCountryside(ctx, camX, track);
    this.drawGrandstandAndCrowd(ctx, camX, tick, track, isLoud, true, FINISH_WORLD_X);
    if (track === 'night') {
      this.drawNightFloodlightTowers(ctx, camX, tick);
    }
    this.drawTopRailAndMarkers(ctx, camX, track);
    this.drawTrackSurface(ctx, camX, track);
    this.drawFinishLine(ctx, camX);

    // Draw all 6 horses in full gallop stride at their exact finish positions
    let winnerLaneIdx = 0;
    let secondLaneIdx = -1;
    let bestSecondPos = -Infinity;
    for (let i = 0; i < 6; i++) {
      const horse = this.horses[i];
      if (!horse) continue;
      if (horse.id === winnerId) {
        winnerLaneIdx = i;
      } else if (photoOpts?.secondId !== undefined) {
        if (horse.id === photoOpts.secondId) secondLaneIdx = i;
      } else {
        const pos = positions[i] ?? 0;
        if (pos > bestSecondPos) {
          bestSecondPos = pos;
          secondLaneIdx = i;
        }
      }

      const pos = positions[i] || 0;
      const worldX = START_WORLD_X - 24 + (pos / 1000) * RUN_WORLD_DIST;
      const screenX = Math.round(worldX - camX);
      const screenY = TRACK_TOP + i * LANE_H - 3;

      const isStumbling = (stumbleUntil?.[horse.id] || 0) > tick;
      const kind: HorseFrameKind = isStumbling ? 'stumble' : 'gallop';
      // Ensure top contenders are caught mid-extended stride crossing the wire
      const isSecond = horse.id === photoOpts?.secondId || (photoOpts?.secondId === undefined && i === secondLaneIdx);
      const frameIdx = horse.id === winnerId || isSecond ? 2 : Math.floor((tick + i * 2) / 2) % 6;

      if (screenX > -42 && screenX < CANVAS_W + 42) {
        drawHorseSprite(ctx, horse.id, kind, frameIdx, screenX, screenY, 1, {
          showShadow: true,
          showNumber: false,
          outfit: this.outfits[horse.id],
        });
      }
    }

    this.drawForegroundRail(ctx, camX, track);
    if (track === 'muddy') {
      this.drawRainOverlay(ctx, tick);
    } else if (track === 'snow') {
      this.drawSnowOverlay(ctx, tick);
    } else if (track === 'night') {
      this.drawNightWarmOverlay(ctx, camX, tick);
    }
    this.viewW = prevViewW;

    const minCropY = TRACK_TOP - 16;
    const clampCropY = (centerY: number, h: number) => {
      const maxCropY = TRACK_TOP + LANE_H * 6 - h + 8;
      return Math.max(minCropY, Math.min(maxCropY, Math.round(centerY - h / 2)));
    };

    const marginUnits =
      secondLaneIdx >= 0 ? Math.abs((positions[winnerLaneIdx] ?? 0) - (positions[secondLaneIdx] ?? 0)) : Infinity;
    const isClose = secondLaneIdx >= 0 && (Boolean(photoOpts?.closeFinish) || marginUnits < 18);
    const laneSpread = secondLaneIdx >= 0 ? Math.abs(winnerLaneIdx - secondLaneIdx) : 0;
    const useSplitWire = isClose && (composition === 'mobile' ? laneSpread >= 2 : laneSpread >= 3);

    outCtx.imageSmoothingEnabled = false;
    const splitY = Math.round((outH + 11 * scale) / 2);

    if (useSplitWire) {
      // Split-Wire: stack 1st (top) and 2nd (bottom) aligned along the exact same checkered wire X
      const topH = splitY - scale;
      const botY = splitY + scale;
      const botH = outH - botY;
      const stripH = composition === 'mobile' ? 22 : 34;
      const stripW = Math.min(CANVAS_W - 20, Math.max(120, Math.round(stripH * (outW / topH))));
      const cropX = Math.max(0, Math.min(CANVAS_W - stripW, fx - Math.round(stripW * 0.66)));
      const topCropY = clampCropY(TRACK_TOP + winnerLaneIdx * LANE_H + 10, stripH);
      const botCropY = clampCropY(TRACK_TOP + secondLaneIdx * LANE_H + 10, stripH);

      outCtx.drawImage(off, cropX, topCropY, stripW, stripH, 0, 0, outW, topH);
      outCtx.drawImage(off, cropX, botCropY, stripW, stripH, 0, botY, outW, botH);
    } else if (isClose) {
      // Nearby-lanes close finish: zoom out slightly centered vertically between 1st & 2nd
      const cropH = composition === 'mobile' ? 44 : laneSpread <= 1 ? 70 : 96;
      const cropW = Math.min(CANVAS_W - 20, Math.round(cropH * (outW / outH)));
      const cropX = Math.max(0, Math.min(CANVAS_W - cropW, fx - Math.round(cropW * 0.66)));
      const midCenterY = TRACK_TOP + ((winnerLaneIdx + secondLaneIdx) / 2) * LANE_H + 10;
      const cropY = clampCropY(midCenterY, cropH);
      outCtx.drawImage(off, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
    } else {
      // Runaway / clear win: tight hero crop on winning horse
      const cropW = composition === 'mobile' ? 105 : 124;
      const cropH = Math.max(24, Math.min(LANE_H * 6, Math.round((cropW * baseH) / baseW)));
      const cropX = Math.max(0, Math.min(CANVAS_W - cropW, fx - Math.round(cropW * 0.66)));
      const winnerCenterY = TRACK_TOP + winnerLaneIdx * LANE_H + 10;
      const cropY = clampCropY(winnerCenterY, cropH);
      outCtx.drawImage(off, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
    }

    // 4. Crisp HD archival contrast pass (no blur/noise grain; keeps vibrant true silk & track pixels sharp!)
    const imgData = outCtx.getImageData(0, 0, outW, outH);
    const data = imgData.data;
    const cx = outW * 0.5;
    const cy = outH * 0.5;
    const maxDist = Math.hypot(cx, cy);

    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const idx = (y * outW + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        const lum = Math.max(0, Math.min(255, ((0.299 * r + 0.587 * g + 0.114 * b) / 255 - 0.5) * 1.12 * 255 + 128));
        const warmR = Math.min(255, lum * 1.03 + 4);
        const warmG = Math.min(255, lum * 0.99 + 2);
        const warmB = Math.min(255, lum * 0.91);

        // Keep 82% crisp native color + 18% warm silver contrast so sprites stay HD sharp
        const fr = warmR * 0.18 + r * 0.82;
        const fg = warmG * 0.18 + g * 0.82;
        const fb = warmB * 0.18 + b * 0.82;

        const dist = Math.hypot(x - cx, y - cy) / maxDist;
        const vig = 1 - Math.pow(dist, 2.8) * 0.14;

        data[idx] = Math.max(0, Math.min(255, fr * vig));
        data[idx + 1] = Math.max(0, Math.min(255, fg * vig));
        data[idx + 2] = Math.max(0, Math.min(255, fb * vig));
      }
    }
    outCtx.putImageData(imgData, 0, 0);

    if (useSplitWire) {
      // Crisp HD optical split-wire bar & 1ST / 2ND corner plates anchored away from top/bottom overlays
      outCtx.fillStyle = '#141210';
      outCtx.fillRect(0, splitY - scale, outW, scale * 2);
      outCtx.fillStyle = 'rgba(223, 176, 76, 0.82)';
      outCtx.fillRect(0, splitY - scale - 1, outW, 1);
      outCtx.fillRect(0, splitY + scale, outW, 1);

      const secondHorseId = this.horses[secondLaneIdx]?.id ?? photoOpts?.secondId ?? '?';
      outCtx.font = `bold ${8 * scale}px monospace`;
      outCtx.fillStyle = 'rgba(20, 17, 14, 0.84)';
      outCtx.fillRect(8 * scale, splitY - 14 * scale, 46 * scale, 11 * scale);
      outCtx.fillRect(8 * scale, splitY + 3 * scale, 46 * scale, 11 * scale);
      outCtx.fillStyle = '#FCE37C';
      outCtx.fillText(`1ST #${winnerId}`, 11 * scale, splitY - 6 * scale);
      outCtx.fillStyle = '#DCE3EC';
      outCtx.fillText(`2ND #${secondHorseId}`, 11 * scale, splitY + 11 * scale);
    }

    // 5. Top Optical Timing Calibration Ruler Strip
    outCtx.fillStyle = 'rgba(20, 17, 14, 0.76)';
    outCtx.fillRect(0, 0, outW, 11 * scale);
    for (let tx = 4 * scale; tx < outW; tx += 6 * scale) {
      const major = (tx / scale) % 30 === 4;
      outCtx.fillStyle = major ? '#FAF6EC' : 'rgba(250, 246, 236, 0.5)';
      outCtx.fillRect(tx, major ? 2 * scale : 5 * scale, scale, major ? 7 * scale : 4 * scale);
    }
    // 6. Crisp inner camera viewfinder corner brackets
    outCtx.fillStyle = 'rgba(250, 246, 236, 0.78)';
    outCtx.fillRect(6 * scale, 16 * scale, 10 * scale, scale);
    outCtx.fillRect(6 * scale, 16 * scale, scale, 10 * scale);
    outCtx.fillRect(outW - 16 * scale, 16 * scale, 10 * scale, scale);
    outCtx.fillRect(outW - 7 * scale, 16 * scale, scale, 10 * scale);
    outCtx.fillRect(6 * scale, outH - 7 * scale, 10 * scale, scale);
    outCtx.fillRect(6 * scale, outH - 16 * scale, scale, 10 * scale);
    outCtx.fillRect(outW - 16 * scale, outH - 7 * scale, 10 * scale, scale);
    outCtx.fillRect(outW - 7 * scale, outH - 16 * scale, scale, 10 * scale);

    // 7. Emulsion corner timestamp imprint
    outCtx.fillStyle = 'rgba(20, 17, 14, 0.74)';
    outCtx.fillRect(8 * scale, outH - 19 * scale, 86 * scale, 11 * scale);
    outCtx.fillStyle = '#DFB04C';
    outCtx.font = `bold ${8 * scale}px monospace`;
    outCtx.fillText(`WIRE · CAM-01`, 12 * scale, outH - 11 * scale);
  }
}

// Mini crisp splash-screen gate preview using the same upgraded track & horse sprites
export function renderSplashGateScene(
  ctx: CanvasRenderingContext2D,
  horses: Horse[],
  conditions: RaceCard['conditions'],
  tick = 0,
  visualTrackOverride?: VisualTrack,
  outfits?: Record<number, HorseOutfit>
) {
  ctx.imageSmoothingEnabled = false;
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const track = visualTrackOverride ?? normalizeVisualTrack(conditions.track);
  const isMuddy = track === 'muddy';
  const isSnow = track === 'snow';
  const isNight = track === 'night';

  // Top miniature grandstand awning & rail strip (Y = 0..26)
  ctx.fillStyle = isNight ? '#0E152B' : isSnow ? '#A4B6C7' : isMuddy ? '#5D6975' : '#8EB1CA';
  ctx.fillRect(0, 0, w, 10);
  if (isNight) {
    // Crisp stars in the night sky
    ctx.fillStyle = '#FFF4CC';
    const stars = [
      [24, 3, 1],
      [76, 2, 1],
      [134, 4, 1],
      [198, 2, 2],
      [264, 3, 1],
      [322, 2, 1],
    ];
    for (const [sx, sy, sz] of stars) {
      if (sx < w) ctx.fillRect(sx, sy, sz, sz);
    }
  } else if (!isMuddy && !isSnow) {
    // Soft pixel clouds on dry day
    ctx.fillStyle = '#D9E8F2';
    ctx.fillRect(42, 3, 18, 3);
    ctx.fillRect(46, 2, 10, 2);
    ctx.fillRect(220, 4, 22, 3);
    ctx.fillRect(225, 2, 12, 2);
  }

  // Striped grandstand awning (Y = 10..17)
  for (let x = 0; x < w; x += 8) {
    ctx.fillStyle = isNight
      ? (x / 8) % 2 === 0 ? '#8C8170' : '#1D3624'
      : (x / 8) % 2 === 0 ? '#F4EEE0' : '#2D5939';
    ctx.fillRect(x, 10, 8, 7);
  }
  if (isSnow) {
    ctx.fillStyle = '#F5FAFE';
    ctx.fillRect(0, 9, w, 2);
  }

  // Infield turf strip (Y = 17..23)
  ctx.fillStyle = isNight ? '#15281A' : isSnow ? '#C9D8E5' : '#2D5429';
  ctx.fillRect(0, 17, w, 6);
  if (isNight) {
    // Warm glowing awning lanterns across full width
    for (let lx = 16; lx < w; lx += 28) {
      const lg = ctx.createRadialGradient(lx, 17, 1, lx, 17, 11);
      lg.addColorStop(0, 'rgba(255, 224, 138, 0.7)');
      lg.addColorStop(1, 'rgba(255, 168, 54, 0)');
      ctx.fillStyle = lg;
      ctx.fillRect(lx - 11, 6, 22, 22);
      ctx.fillStyle = '#FFF6D6';
      ctx.fillRect(lx, 16, 2, 2);
    }
  }

  // Top track rail with evenly spaced posts (Y = 23..26)
  ctx.fillStyle = isNight ? '#D9CEB4' : '#FAF6EC';
  ctx.fillRect(0, 23, w, 2);
  ctx.fillStyle = isNight ? '#8D8472' : '#B5AA96';
  ctx.fillRect(0, 25, w, 1);
  for (let px = 12; px < w; px += 28) {
    ctx.fillStyle = isNight ? '#CFC4AA' : '#EDE6D6';
    ctx.fillRect(px, 21, 2, 5);
  }

  // 6 lanes starting at Y = 26 (23px each -> 26 + 138 = 164px exact)
  const laneTop = 26;
  const laneH = Math.floor((h - laneTop) / 6);
  for (let i = 0; i < 6; i++) {
    const ly = laneTop + i * laneH;
    ctx.fillStyle = isMuddy
      ? i % 2 === 0 ? '#694E35' : '#5F462F'
      : isSnow
        ? i % 2 === 0 ? '#DDE7F0' : '#D2DEE9'
        : isNight
          ? i % 2 === 0 ? '#554130' : '#4D3B2B'
          : i % 2 === 0 ? '#BC9261' : '#B38858';
    ctx.fillRect(0, ly, w, laneH);
    if (i > 0) {
      ctx.fillStyle = isMuddy ? '#4D3825' : isSnow ? '#AEBFD0' : isNight ? '#392B1E' : '#9B7346';
      ctx.fillRect(0, ly, w, 1);
    }

    // Subtle track grain flecks for organic texture across the full width
    ctx.fillStyle = isMuddy
      ? 'rgba(42, 28, 16, 0.35)'
      : isSnow
        ? 'rgba(255, 255, 255, 0.5)'
        : isNight
          ? 'rgba(255, 206, 128, 0.08)'
          : 'rgba(128, 90, 48, 0.25)';
    for (let gx = 74 + (i * 19) % 23; gx < w - 8; gx += 34) {
      ctx.fillRect(gx, ly + 5 + ((i * 7 + gx) % 12), 2, 1);
    }
  }

  // Warm floodlight pool on splash track for night races
  if (isNight) {
    const pool = ctx.createRadialGradient(w * 0.48, h * 0.52, 12, w * 0.48, h * 0.52, w * 0.56);
    pool.addColorStop(0, 'rgba(255, 206, 112, 0.28)');
    pool.addColorStop(0.6, 'rgba(255, 166, 58, 0.10)');
    pool.addColorStop(1, 'rgba(12, 16, 32, 0.20)');
    ctx.fillStyle = pool;
    ctx.fillRect(0, laneTop, w, h - laneTop);
  }

  // Subtle chalk starting line running cleanly down all 6 lanes
  ctx.fillStyle = isSnow ? 'rgba(92, 114, 136, 0.35)' : 'rgba(250, 246, 236, 0.32)';
  ctx.fillRect(60, laneTop, 1, h - laneTop);

  for (let i = 0; i < 6; i++) {
    const ly = laneTop + i * laneH;

    // Starting gate box
    ctx.fillStyle = '#8F887A';
    ctx.fillRect(10, ly, 2, laneH);
    ctx.fillStyle = '#FAF6EC';
    ctx.fillRect(55, ly, 2, laneH);
    ctx.fillStyle = '#C83232';
    ctx.fillRect(57, ly + 3, 2, laneH - 6);

    const horse = horses[i];
    if (horse) {
      const frame = Math.floor((tick + i * 5) / 20) % 2;
      drawHorseSprite(ctx, horse.id, 'idle', frame, 13, ly - 1, 1, {
        showShadow: true,
        showNumber: false,
        outfit: outfits?.[horse.id],
      });
    }
  }

  // Light snow flurry on splash preview
  if (isSnow) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 24; i++) {
      const sx = ((i * 31 - tick * 2) % w + w) % w;
      const sy = (i * 19 + tick * 2) % h;
      ctx.fillRect(sx, sy, 2, 2);
    }
  }
}
