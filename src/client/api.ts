// Client data adapter - uses mock JSON until backend integration (Nov 30)
import type { RaceCard, CrowdView, RaceResult, Leaderboard, Tip } from '../shared/types.js';
import { simulateRace } from '../shared/engine.js';
import { HORSE_PALETTES } from './sprites/horses.js';
import todayMock from '../../mock/today.json' with { type: 'json' };
import crowdMock from '../../mock/crowd.json' with { type: 'json' };
import resultMock from '../../mock/result.json' with { type: 'json' };
import leaderboardMock from '../../mock/leaderboard.json' with { type: 'json' };

// Mock data only in the local `npm run dev:ui` preview; the Reddit build (`vite build`) always uses the real server.
const USE_MOCK = import.meta.env.DEV;
export const IS_MOCK_MODE = USE_MOCK;

export async function fetchToday(): Promise<RaceCard> {
  if (USE_MOCK) {
    const card = structuredClone(todayMock) as unknown as RaceCard;
    // Apply updated UI roster names in local mock mode without touching shared/mock files
    card.horses = card.horses.map((h) => ({
      ...h,
      name: HORSE_PALETTES[h.id]?.name ?? h.name,
    }));
    return card;
  }
  const res = await fetch('/api/today');
  if (!res.ok) throw new Error('Failed to load today race card');
  return res.json();
}

export async function submitTip(tip: Tip): Promise<{ status: string; message: string }> {
  if (USE_MOCK) {
    return { status: 'ok', message: 'Tip recorded in mock mode.' };
  }
  const res = await fetch('/api/tip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(tip),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to submit tip');
  }
  return res.json();
}

/**
 * Fetches community crowd shares. Returns null if the server responds 403
 * (crowd picks stay hidden until the player locks in their tip).
 */
export async function fetchCrowd(day: number): Promise<CrowdView | null> {
  if (USE_MOCK) {
    return structuredClone(crowdMock) as CrowdView;
  }
  const res = await fetch(`/api/crowd/${day}`);
  if (res.status === 403) return null;
  if (!res.ok) throw new Error('Failed to load crowd picks');
  return res.json();
}

/**
 * Fetches official stored race result. Returns null if the server responds 404
 * (the daily race has not run yet).
 */
export async function fetchResult(day: number, card?: RaceCard, crowd?: CrowdView | null): Promise<RaceResult | null> {
  if (USE_MOCK) {
    // Generate full ~280-tick deterministic frames from the shared engine so the mock replay
    // renders real gallops, stumbles, and commentary synced to today's conditions.
    if (card) {
      const sim = simulateRace(
        card.horses,
        card.conditions,
        {
          carrots: crowd?.carrots ?? [0, 0, 0, 0, 0, 0],
          bells: crowd?.bells ?? [0, 0, 0, 0, 0, 0],
        },
        20261201 + day
      );
      return {
        ...sim,
        day,
        myPoints: (resultMock as RaceResult).myPoints,
        myPlace: (resultMock as RaceResult).myPlace,
      };
    }
    return structuredClone(resultMock) as RaceResult;
  }
  const res = await fetch(`/api/result/${day}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Failed to load race result');
  return res.json();
}

export async function fetchLeaderboard(): Promise<Leaderboard> {
  if (USE_MOCK) {
    return structuredClone(leaderboardMock) as Leaderboard;
  }
  const res = await fetch('/api/leaderboard');
  if (!res.ok) return { season: [], horses: [] };
  return res.json();
}
