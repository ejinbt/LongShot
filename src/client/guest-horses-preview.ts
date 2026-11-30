import { GUEST_HORSES } from './sprites/guest-horses.ts';
import { drawHorseSprite, renderHorsePortraitToCanvas, setActiveGuestHorse } from './sprites/horses.ts';

const stable = document.querySelector<HTMLElement>('#stable');
if (!stable) throw new Error('Missing guest stable');

for (const horse of GUEST_HORSES) {
  const card = document.createElement('article');
  const name = document.createElement('h2');
  name.textContent = horse.name;
  const sub = document.createElement('div');
  sub.className = 'sub';
  sub.textContent = horse.pronouns;
  const art = document.createElement('div');
  art.className = 'art';
  const portrait = document.createElement('canvas');
  portrait.className = 'portrait';
  const runner = document.createElement('canvas');
  runner.className = 'runner';
  runner.width = 120;
  runner.height = 84;
  const stats = document.createElement('p');
  stats.className = 'stats';
  stats.textContent = `Speed ${horse.speed} · Stamina ${horse.stamina} · Mud ${horse.mud} · ${horse.nerves}`;
  const bio = document.createElement('p');
  bio.className = 'bio';
  bio.textContent = horse.bio;
  setActiveGuestHorse(horse.id);
  renderHorsePortraitToCanvas(portrait, 6, 3);
  const ctx = runner.getContext('2d');
  if (ctx) drawHorseSprite(ctx, 6, 'gallop', 0, 0, 0, 3, { showNumber: false });
  art.append(portrait, runner);
  card.append(name, sub, art, stats, bio);
  stable.append(card);
}
setActiveGuestHorse(null);
