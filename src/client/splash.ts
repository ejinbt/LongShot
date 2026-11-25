import './style.css';
import { fetchToday } from './api.js';
import { renderSplashGateScene } from './sprites/track.js';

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
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        renderSplashGateScene(ctx, today.horses, today.conditions, 0);
        if (!reducedMotion) {
          let tick = 0;
          window.setInterval(() => {
            tick++;
            renderSplashGateScene(ctx, today.horses, today.conditions, tick);
          }, 120);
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
