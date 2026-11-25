import './style.css';
import { fetchToday } from './api.js';
import { drawHorseSprite } from './sprites/horses.js';

async function initSplash() {
  try {
    const today = await fetchToday();
    const dayEl = document.getElementById('splash-day');
    const condEl = document.getElementById('splash-conditions');

    if (dayEl) dayEl.textContent = `RACE DAY ${String(today.day).padStart(2, '0')}`;
    if (condEl) {
      const trackLabel = today.conditions.track === 'muddy' ? 'Muddy' : 'Dry';
      const distLabel = today.conditions.dist.charAt(0).toUpperCase() + today.conditions.dist.slice(1);
      const crowdLabel = today.conditions.crowd === 'loud' ? 'Loud crowd' : 'Quiet crowd';
      condEl.textContent = `${trackLabel} ${distLabel} · ${crowdLabel} · Closes 00:00 UTC`;
    }

    const canvas = document.getElementById('splashCanvas') as HTMLCanvasElement | null;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        const isMuddy = today.conditions.track === 'muddy';
        const trackBg = isMuddy ? '#634A32' : '#A88255';
        const laneLine = isMuddy ? '#4A3623' : '#8A673F';

        // Draw mini paddock / starting gate preview with all 6 horses
        ctx.fillStyle = trackBg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const laneH = canvas.height / 6;
        for (let i = 0; i < 6; i++) {
          const y = i * laneH;
          ctx.fillStyle = laneLine;
          ctx.fillRect(0, y, canvas.width, 1);

          // Starting gate box
          ctx.strokeStyle = '#D8D1C2';
          ctx.lineWidth = 1;
          ctx.strokeRect(12, y + 3, 48, laneH - 6);

          const horse = today.horses[i];
          if (horse) {
            drawHorseSprite(ctx, horse.id, 'idle', 0, 14, y + 4, 1);

            // Horse name + lane label beside gate
            ctx.fillStyle = '#FDFBF7';
            ctx.font = 'bold 11px Georgia, serif';
            ctx.fillText(`${horse.id}. ${horse.name}`, 72, y + 20);
          }
        }
      }
    }
  } catch (err) {
    console.error('Failed to render splash preview:', err);
  }

  const btn = document.getElementById('btn-open-game');
  btn?.addEventListener('click', () => {
    window.location.href = './game.html';
  });
}

initSplash();
