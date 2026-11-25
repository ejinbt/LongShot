import './style.css';
import { fetchToday } from './api.js';
import { renderSplashGateScene } from './sprites/track.js';
import { getSignatureRibbonCss } from './sprites/patterns.js';

async function initSplash() {
  const ribbon = document.getElementById('splash-ribbon');
  if (ribbon) ribbon.style.backgroundImage = getSignatureRibbonCss();

  try {
    const today = await fetchToday();
    const dayEl = document.getElementById('splash-day');
    const condEl = document.getElementById('splash-conditions');

    if (dayEl) dayEl.textContent = `RACE DAY ${String(today.day).padStart(2, '0')}`;
    if (condEl) {
      const trackLabel = today.conditions.track === 'muddy' ? 'Muddy' : 'Dry';
      const crowdSentence =
        today.conditions.crowd === 'loud'
          ? 'Loud crowd in the stands.'
          : 'Quiet crowd in the stands.';
      condEl.textContent = `${trackLabel} ${today.conditions.dist} today. ${crowdSentence}`;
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
