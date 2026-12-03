// Dev-only: draws a mid-race frame of the real race track for the promo poster (src/client/poster.html).
import { RaceTrackRenderer } from './sprites/track.ts';
import { setUpField } from '../shared/builds.ts';
import type { Horse } from '../shared/types.ts';

const horses = setUpField({}).map(({ startForm, ...h }) => ({ ...h, form: startForm })) as Horse[];
const canvas = document.getElementById('track') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const track = (new URLSearchParams(location.search).get('track') ?? 'dry') as 'dry' | 'muddy' | 'snow' | 'night';
const renderer = new RaceTrackRenderer(horses, { track, dist: 'mile', crowd: 'loud' }, 1);
const positions = [540, 560, 520, 575, 530, 550];
for (let t = 0; t < 120; t++) renderer.render(ctx, positions, t, { isRacing: true, finished: false, snapCamera: true });

// Step 1 badge: a little pixel horse (not a ticket, which reads like a betting slip).
import { drawHorseSprite } from './sprites/horses.ts';
const pick = document.getElementById('pick-horse') as HTMLCanvasElement | null;
const pctx = pick?.getContext('2d');
if (pctx) {
  pctx.imageSmoothingEnabled = false;
  drawHorseSprite(pctx, 1, 'gallop', 1, 0, 9, 1, { showShadow: false, showNumber: false });
}
