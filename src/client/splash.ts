import './style.css';
import { fetchToday } from './api.js';
import { renderSplashGateScene, normalizeVisualTrack, type VisualTrack } from './sprites/track.js';
import { IS_MOCK_MODE } from './api.js';
import { getSignatureRibbonCss, getBackgroundPatternCss } from './sprites/patterns.js';

async function initSplash() {
  const bg = document.getElementById('splash-bg-pattern');
  if (bg) bg.style.backgroundImage = getBackgroundPatternCss();

  const ribbon = document.getElementById('splash-ribbon');
  if (ribbon) ribbon.style.backgroundImage = getSignatureRibbonCss();

  try {
    const today = await fetchToday();
    const dayEl = document.getElementById('splash-day');
    const condEl = document.getElementById('splash-conditions');
    const timerEl = document.getElementById('splash-timer');

    if (dayEl) dayEl.textContent = `DAY ${String(today.day).padStart(2, '0')}`;
    if (timerEl) {
      if (today.status === 'finished') {
        timerEl.textContent = 'OFFICIAL';
      } else if (today.closesAt) {
        const diffSec = Math.max(0, Math.floor((new Date(today.closesAt).getTime() - Date.now()) / 1000));
        if (Number.isFinite(diffSec) && diffSec > 0) {
          const hrs = Math.floor(diffSec / 3600);
          const mins = Math.floor((diffSec % 3600) / 60);
          timerEl.textContent = hrs > 0 ? `POST IN ${hrs}H ${mins}M` : `POST IN ${mins}M`;
        } else {
          timerEl.textContent = 'POST TIME';
        }
      }
    }

    let visualTrack: VisualTrack = normalizeVisualTrack(today.conditions.track);
    if (IS_MOCK_MODE) {
      const paramTrack = new URLSearchParams(window.location.search).get('track');
      if (paramTrack === 'dry' || paramTrack === 'muddy' || paramTrack === 'snow' || paramTrack === 'night') {
        visualTrack = paramTrack;
      }
    }

    if (condEl) {
      const trackLabel =
        visualTrack === 'muddy'
          ? 'Muddy'
          : visualTrack === 'snow'
            ? 'Snowy'
            : visualTrack === 'night'
              ? 'Night'
              : 'Dry';
      const crowdSentence =
        today.conditions.crowd === 'loud'
          ? 'Loud crowd in the stands.'
          : 'Quiet crowd in the stands.';
      const lead =
        visualTrack === 'night'
          ? `Night ${today.conditions.dist} under the lights today.`
          : `${trackLabel} ${today.conditions.dist} today.`;
      condEl.textContent = `${lead} ${crowdSentence}`;
    }

    const canvas = document.getElementById('splashCanvas') as HTMLCanvasElement | null;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        renderSplashGateScene(ctx, today.horses, today.conditions, 0, visualTrack);
        if (!reducedMotion) {
          let tick = 0;
          window.setInterval(() => {
            tick++;
            renderSplashGateScene(ctx, today.horses, today.conditions, tick, visualTrack);
          }, 120);
        }
      }
    }
  } catch (err) {
    console.error('Failed to render splash preview:', err);
  }

  const btn = document.getElementById('btn-open-game');
  btn?.addEventListener('click', async (event) => {
    try {
      const mod = (await import('@devvit/web/client')) as {
        requestExpandedMode?: (ev: MouseEvent, entry: string) => void | Promise<void>;
      };
      if (typeof mod.requestExpandedMode === 'function') {
        await mod.requestExpandedMode(event, 'game');
        return;
      }
    } catch {
      // Local browser fallback outside Reddit Devvit host
    }
    window.location.href = './game.html';
  });
}

initSplash();
