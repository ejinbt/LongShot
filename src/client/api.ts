// Client data adapter - uses mock JSON until backend integration (Nov 30)
import type { RaceCard, CrowdView, RaceResult, Leaderboard, Tip } from '../shared/types.js';
import { simulateRace } from '../shared/engine.js';
import todayMock from '../../mock/today.json' with { type: 'json' };
import crowdMock from '../../mock/crowd.json' with { type: 'json' };
import resultMock from '../../mock/result.json' with { type: 'json' };
import leaderboardMock from '../../mock/leaderboard.json' with { type: 'json' };

const USE_MOCK = true;

export async function fetchToday(): Promise<RaceCard> {
  if (USE_MOCK) {
    return structuredClone(todayMock) as unknown as RaceCard;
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

export async function fetchCrowd(day: number): Promise<CrowdView> {
  if (USE_MOCK) {
    return structuredClone(crowdMock) as CrowdView;
  }
  const res = await fetch(`/api/crowd/${day}`);
  if (!res.ok) throw new Error('Crowd picks locked');
  return res.json();
}

export async function fetchResult(day: number, card?: RaceCard, crowd?: CrowdView): Promise<RaceResult> {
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
  if (!res.ok) throw new Error('Race result not available yet');
  return res.json();
}

export async function fetchLeaderboard(): Promise<Leaderboard> {
  if (USE_MOCK) {
    return structuredClone(leaderboardMock) as Leaderboard;
  }
  const res = await fetch('/api/leaderboard');
  if (!res.ok) throw new Error('Failed to load leaderboard');
  return res.json();
}
