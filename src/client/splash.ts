import './style.css';
import { fetchToday, fetchStableState, extractOutfitsFromStable, IS_MOCK_MODE } from './api.js';
import { renderSplashGateScene, normalizeVisualTrack, type VisualTrack } from './sprites/track.js';
import { HORSE_PALETTES, HORSE_TRACK_FIT, resolveHorsePalette, setHorseColorOverrides } from './sprites/horses.js';
import { getSignatureRibbonCss, getBackgroundPatternCss } from './sprites/patterns.js';
import type { Horse } from '../shared/types.js';

function renderSplashLaneLabels(horses: Horse[], track: VisualTrack) {
  const container = document.getElementById('splash-lane-labels');
  if (!container) return;

  container.classList.toggle('is-snow', track === 'snow');
  container.innerHTML = '';

  for (const horse of horses.slice(0, 6)) {
    const pal = resolveHorsePalette(horse.id);
    const row = document.createElement('div');
    row.className = 'splash-lane-row';

    const left = document.createElement('div');
    left.className = 'splash-lane-left';

    const num = document.createElement('span');
    num.className = 'splash-lane-num';
    num.style.backgroundColor = pal.silk || horse.silk;
    num.textContent = String(horse.id);

    const name = document.createElement('span');
    name.className = 'splash-lane-name';
    name.textContent = horse.name;

    left.append(num, name);

    const meta = document.createElement('span');
    meta.className = 'splash-lane-meta';
    const fitFallback = HORSE_TRACK_FIT[horse.id];
    const trackFit =
      track === 'muddy'
        ? horse.mud ?? fitFallback?.mud
        : track === 'snow'
          ? horse.snow ?? fitFallback?.snow
          : track === 'night'
            ? horse.night ?? fitFallback?.night
            : 'neutral';

    if (trackFit === 'loves') {
      meta.classList.add('is-fit-good');
      meta.textContent =
        track === 'muddy' ? 'MUD FIT' : track === 'snow' ? 'SNOW FIT' : 'NIGHT FIT';
    } else {
      meta.textContent = `SPD ${horse.speed} · STM ${horse.stamina}`;
    }

    row.append(left, meta);
    container.appendChild(row);
  }
}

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

    const isClosed =
      today.status === 'closed' ||
      (!IS_MOCK_MODE &&
        today.status === 'open' &&
        Boolean(today.closesAt) &&
        Date.now() >= new Date(today.closesAt).getTime());

    if (dayEl) dayEl.textContent = `DAY ${String(today.day).padStart(2, '0')}`;
    if (timerEl) {
      if (today.status === 'finished') {
        timerEl.textContent = 'OFFICIAL';
      } else if (isClosed) {
        timerEl.textContent = 'TIPS CLOSED';
      } else if (today.closesAt) {
        const diffSec = Math.max(0, Math.floor((new Date(today.closesAt).getTime() - Date.now()) / 1000));
        if (Number.isFinite(diffSec) && diffSec > 0) {
          const hrs = Math.floor(diffSec / 3600);
          const mins = Math.floor((diffSec % 3600) / 60);
          timerEl.textContent = hrs > 0 ? `POST IN ${hrs}H ${mins}M` : `POST IN ${mins}M`;
        } else {
          timerEl.textContent = 'TIPS CLOSED';
        }
      }
    }

    const openBtn = document.getElementById('btn-open-game');
    if (openBtn) {
      if (today.status === 'finished') {
        openBtn.textContent = 'Watch Official Race';
      } else if (isClosed) {
        openBtn.textContent = 'Tips closed, race starting';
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

    const stable = await fetchStableState(today.day);
    const outfits = stable.available ? extractOutfitsFromStable(stable.horses) : undefined;
    const displayHorses = today.horses.map((h) => ({
      ...h,
      name: stable.horses[h.id]?.customName?.name ?? h.name,
    }));
    setHorseColorOverrides(displayHorses);

    renderSplashLaneLabels(displayHorses, visualTrack);

    const canvas = document.getElementById('splashCanvas') as HTMLCanvasElement | null;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        renderSplashGateScene(ctx, displayHorses, today.conditions, 0, visualTrack, outfits);
        if (!reducedMotion) {
          let tick = 0;
          window.setInterval(() => {
            tick++;
            renderSplashGateScene(ctx, displayHorses, today.conditions, tick, visualTrack, outfits);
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
