// Client data adapter - uses mock JSON until backend integration (Nov 30)
import type { RaceCard, CrowdView, RaceResult, Leaderboard, Tip } from '../shared/types.js';
import { conditionsFromSeed, crowdShares, DEFAULT_TUNING, mulberry32, simulateRace, type Tuning } from '../shared/engine.js';
import { explainRace } from '../shared/why.js';
import { callRace } from '../shared/commentary.js';
import { forecastFor } from '../shared/forecast.js';
import { ROSTER } from '../shared/roster.js';
import { rotateMockField } from './daily-guest-rotation.js';
import { displayRaceCard, displayRaceResult } from './horse-display.js';
import {
  ACCESSORY_BY_ID,
  NAME_CLAIM_COST_HAY,
  type AccessoryId,
  type AccessorySlot,
  type HorseOutfit,
} from './sprites/accessories.js';
import { STARTER_CHEST_HAY } from '../shared/stable.js';
import todayMock from '../../mock/today.json' with { type: 'json' };
import crowdMock from '../../mock/crowd.json' with { type: 'json' };
import resultMock from '../../mock/result.json' with { type: 'json' };
import leaderboardMock from '../../mock/leaderboard.json' with { type: 'json' };

// Mock data only in the local `npm run dev:ui` preview; the Reddit build (`vite build`) always uses the real server.
const USE_MOCK = import.meta.env.DEV;
export const IS_MOCK_MODE = USE_MOCK;

const STORAGE_MOCK_WATCHED_PREFIX = 'daily_derby_mock_watched_v1_day_';
const STORAGE_MOCK_MOD_SETUP_KEY = 'daily_derby_mock_mod_setup_v1';
const STORAGE_MOCK_SEED_KEY = 'daily_derby_mock_seed_v1';

// Local dev only (USE_MOCK = import.meta.env.DEV): high-variance tuning so local test races
// feature constant lead changes, late surges, and unpredictable winners. Never used on Reddit.
const LOCAL_UNPREDICTABLE_TUNING: Tuning = {
  luck: 1.85,
  damping: 8,
  carrot: 4.0,
  bell: 0.011,
};

function buildLocalSeedCrowd(seed: number): CrowdView {
  const rand = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const picks = Array.from({ length: 6 }, () => 8 + Math.floor(rand() * 36));
  const players = picks.reduce((sum, n) => sum + n, 0);
  const carrots = Array.from({ length: 6 }, () => 4 + Math.floor(rand() * 28));
  const bells = Array.from({ length: 6 }, () => 3 + Math.floor(rand() * 24));
  return {
    players,
    share: crowdShares(picks),
    carrots,
    bells,
  };
}

function getOrCreateLocalMockSeed(horses: RaceCard['horses']): number {
  const urlSeed = Number(new URLSearchParams(window.location.search).get('seed'));
  if (Number.isInteger(urlSeed) && urlSeed > 0) return urlSeed >>> 0;

  try {
    const saved = Number(window.localStorage.getItem(STORAGE_MOCK_SEED_KEY));
    if (Number.isInteger(saved) && saved > 0) return saved >>> 0;
  } catch {
    // Ignore storage errors
  }

  const base = ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 20261207;
  let bestSeed = base;
  let bestScore = -1;

  for (let i = 0; i < 18; i++) {
    const candidate = (base + i * 7919) >>> 0;
    const cond = conditionsFromSeed(candidate);
    const crowd = buildLocalSeedCrowd(candidate);
    const sim = simulateRace(
      horses,
      cond,
      { carrots: crowd.carrots, bells: crowd.bells, players: crowd.players },
      candidate,
      LOCAL_UNPREDICTABLE_TUNING
    );

    const endTick = sim.replay?.finishTick ?? sim.frames.length - 1;
    const leaders = new Set<number>();
    let earlyLeader = -1;
    for (const frac of [0.22, 0.4, 0.58, 0.75, 0.9, 1]) {
      const tick = Math.min(sim.frames.length - 1, Math.max(0, Math.round(endTick * frac)));
      const row = sim.frames[tick];
      if (!row) continue;
      let leadIdx = 0;
      for (let h = 1; h < row.length; h++) {
        if ((row[h] ?? 0) > (row[leadIdx] ?? 0)) leadIdx = h;
      }
      const leadId = horses[leadIdx]?.id ?? leadIdx + 1;
      if (frac === 0.22) earlyLeader = leadId;
      leaders.add(leadId);
    }

    const winnerId = sim.order[0];
    const marginLengths = sim.replay?.margin?.lengths ?? 2;
    let score = leaders.size * 4;
    if (earlyLeader !== -1 && earlyLeader !== winnerId) score += 3;
    if (marginLengths <= 1.2) score += 2;
    if (sim.events.filter((e) => e.horseId).length >= 3) score += 1;

    if (score > bestScore) {
      bestScore = score;
      bestSeed = candidate;
    }
  }

  try {
    window.localStorage.setItem(STORAGE_MOCK_SEED_KEY, String(bestSeed));
  } catch {
    // Ignore storage errors
  }
  return bestSeed;
}

export interface ModHorseSetupEntry {
  name?: string;
  coat?: string;
  silk?: string;
  eyeColor?: string;
  eyeStyle?: 'classic' | 'glowing' | 'starry' | 'fierce';
  bootColor?: string;
  build?: string;
}

export function loadMockModHorseSetups(): Record<number, ModHorseSetupEntry> {
  if (!USE_MOCK) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_MOCK_MOD_SETUP_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<number, ModHorseSetupEntry>;
  } catch {
    return {};
  }
}

function upgradeLegacyTodayMockNames(card: RaceCard): RaceCard {
  card.horses = card.horses.map((h) => {
    const def = ROSTER.find((r) => r.id === h.id);
    if (!def) return h;
    return {
      ...h,
      name: def.name,
      silk: def.silk,
      snow: h.snow ?? def.snow,
      night: h.night ?? def.night,
    };
  });
  return card;
}

function applyMockModSetupsToCard(card: RaceCard): RaceCard {
  const setups = loadMockModHorseSetups();
  if (Object.keys(setups).length === 0) return card;
  card.horses = card.horses.map((h) => {
    const s = setups[h.id];
    if (!s) return h;
    return {
      ...h,
      ...(s.name ? { name: s.name } : {}),
      ...(s.coat ? { coat: s.coat } : {}),
      ...(s.silk ? { silk: s.silk } : {}),
      ...(s.eyeColor ? { eyeColor: s.eyeColor } : {}),
      ...(s.eyeStyle ? { eyeStyle: s.eyeStyle } : {}),
      ...(s.bootColor ? { bootColor: s.bootColor } : {}),
    };
  });
  return card;
}

interface MockFixtureFile {
  _about?: string;
  _expect?: Record<string, unknown>;
  card: RaceCard;
  crowd: CrowdView;
  result: RaceResult;
  stable?: Partial<StableState>;
}

const FIXTURE_LOADERS = USE_MOCK
  ? import.meta.glob('../../mock/fixtures/*.json')
  : ({} as Record<string, () => Promise<unknown>>);

let cachedFixtureName: string | null = null;
let cachedFixtureData: MockFixtureFile | null = null;

async function loadActiveFixture(): Promise<MockFixtureFile | null> {
  if (!USE_MOCK) return null;
  const name = new URLSearchParams(window.location.search).get('fixture')?.trim();
  if (!name) return null;
  if (cachedFixtureName === name && cachedFixtureData) return cachedFixtureData;
  const loader = FIXTURE_LOADERS[`../../mock/fixtures/${name}.json`];
  if (!loader) {
    console.warn(`[fixture] Unknown fixture "${name}"`);
    return null;
  }
  const mod = (await loader()) as { default?: MockFixtureFile } | MockFixtureFile;
  const data = ('default' in mod && mod.default ? mod.default : mod) as MockFixtureFile;
  cachedFixtureName = name;
  cachedFixtureData = data;
  return data;
}

export async function fetchToday(): Promise<RaceCard> {
  if (USE_MOCK) {
    const fixture = await loadActiveFixture();
    const params = new URLSearchParams(window.location.search);
    if (fixture) {
      const card = structuredClone(fixture.card);
      const statusParam = params.get('status');
      if (statusParam === 'finished' || statusParam === 'closed' || statusParam === 'open') {
        card.status = statusParam;
      }
      if (params.get('watched') === 'true') {
        card.watched = true;
      } else if (params.get('watched') === 'false') {
        card.watched = false;
      }
      card.myTake = localStorage.getItem(`daily_derby_mock_take_${card.day}`) === 'true';
      return displayRaceCard(rotateMockField(applyMockModSetupsToCard(card), Number(params.get('day') || card.day)));
    }
    const card = upgradeLegacyTodayMockNames(structuredClone(todayMock) as unknown as RaceCard);
    const withModSetup = rotateMockField(applyMockModSetupsToCard(card), Number(params.get('day') || card.day));
    withModSetup.myTake = localStorage.getItem(`daily_derby_mock_take_${withModSetup.day}`) === 'true';
    const localSeed = getOrCreateLocalMockSeed(withModSetup.horses);
    withModSetup.conditions = conditionsFromSeed(localSeed);
    const statusParam = params.get('status');
    if (statusParam === 'finished' || statusParam === 'closed') {
      withModSetup.status = statusParam;
    }
    if (withModSetup.status === 'closed') {
      withModSetup.closesAt = Date.now() - 1000;
    }
    const watchedKey = `${STORAGE_MOCK_WATCHED_PREFIX}${withModSetup.day}`;
    if (params.get('watched') === 'false') {
      try {
        window.localStorage.removeItem(watchedKey);
      } catch {
        // Ignore storage errors
      }
    }
    if (withModSetup.status === 'finished') {
      try {
        withModSetup.watched = window.localStorage.getItem(watchedKey) === 'true';
      } catch {
        withModSetup.watched = false;
      }
    }
    withModSetup.forecast = forecastFor(withModSetup.day + 1, (localSeed + 1) >>> 0);
    return displayRaceCard(withModSetup);
  }
  const res = await fetch('/api/today');
  if (!res.ok) throw new Error('Failed to load today race card');
  return displayRaceCard(await res.json() as RaceCard);
}

export async function markRaceWatched(day: number, how: 'replay' | 'skip' = 'replay'): Promise<void> {
  if (USE_MOCK) {
    try {
      window.localStorage.setItem(`${STORAGE_MOCK_WATCHED_PREFIX}${day}`, 'true');
    } catch {
      // Ignore storage errors
    }
    return;
  }
  try {
    await fetch('/api/watched', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day, how }),
    });
  } catch {
    // Non-blocking: UI still shows results cleanly
  }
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

export async function postTake(note: string, day: number): Promise<void> {
  if (USE_MOCK) {
    const key = `daily_derby_mock_take_${day}`;
    if (localStorage.getItem(key) === 'true') throw new Error('Take already posted today.');
    localStorage.setItem(key, 'true');
    return;
  }
  const res = await fetch('/api/take', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
  });
  const data = await res.json().catch(() => ({})) as { status?: string; error?: string };
  if (!res.ok || data.status !== 'posted') throw new Error(data.error || 'Could not post your take.');
}

/**
 * Fetches community crowd shares. Returns null if the server responds 403
 * (crowd picks stay hidden until the player locks in their tip).
 */
export async function fetchCrowd(day: number): Promise<CrowdView | null> {
  if (USE_MOCK) {
    const fixture = await loadActiveFixture();
    if (fixture) return structuredClone(fixture.crowd);
    const defaultHorses = upgradeLegacyTodayMockNames(structuredClone(todayMock) as unknown as RaceCard).horses;
    const localSeed = getOrCreateLocalMockSeed(defaultHorses);
    return buildLocalSeedCrowd(localSeed);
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
function rewriteResultHorseNames(
  result: RaceResult,
  origHorses: readonly RaceCard['horses'][number][],
  updatedHorses: readonly RaceCard['horses'][number][]
): RaceResult {
  const pairs: Array<[RegExp, string]> = [];
  for (const oldH of origHorses) {
    const newH = updatedHorses.find((h) => h.id === oldH.id);
    if (!newH || !oldH.name || oldH.name === newH.name) continue;
    const escaped = oldH.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    pairs.push([new RegExp(escaped, 'g'), newH.name]);
  }
  if (pairs.length === 0) return result;
  const swap = (text: string) => {
    let out = text;
    for (const [re, rep] of pairs) out = out.replace(re, rep);
    return out;
  };
  return {
    ...result,
    events: result.events.map((ev) => ({ ...ev, text: swap(ev.text) })),
    ...(result.why ? { why: result.why.map(swap) } : {}),
    ...(result.whyMine ? { whyMine: swap(result.whyMine) } : {}),
  };
}

/** In a practice race, your own carrot or bell counts as if this many players all did the same. */
export const PRACTICE_CROWD = 20;

/**
 * A practice race: today's card and today's crowd actions, run on this device with a fresh random seed.
 * Your own carrot or bell (if any) counts as a full crowd of PRACTICE_CROWD agreeing, so the effect is easy to see.
 * Never sent anywhere and never saved: the official race (its own private seed, 00:00 UTC) is untouched.
 */
export function practiceResult(card: RaceCard, crowd: CrowdView | null, action?: Tip['action']): RaceResult {
  const seed = (Math.random() * 0xffffffff) >>> 0;
  const zeros = card.horses.map(() => 0);
  const players = Math.max(crowd?.players ?? 0, action ? PRACTICE_CROWD : 0);
  const carrots = [...(crowd?.carrots ?? zeros)];
  const bells = [...(crowd?.bells ?? zeros)];
  const target = action ? card.horses.findIndex((h) => h.id === action.horseId) : -1;
  if (action && target >= 0) (action.kind === 'carrot' ? carrots : bells)[target] = players;
  const effects = { carrots, bells, players };
  const sim = simulateRace(card.horses, card.conditions, effects, seed, DEFAULT_TUNING);
  const call = callRace(sim, {
    horses: card.horses,
    conditions: card.conditions,
    shares: crowd?.share ?? zeros,
    bells,
    players,
    history: card.horses.map(() => []),
  });
  const why = explainRace(sim, { horses: card.horses, conditions: card.conditions, effects, seed, tuning: DEFAULT_TUNING });
  return displayRaceResult({ ...sim, events: call.events, day: card.day, ...(why.length ? { why } : {}) });
}

export async function fetchResult(day: number, card?: RaceCard, crowd?: CrowdView | null): Promise<RaceResult | null> {
  if (USE_MOCK) {
    const fixture = await loadActiveFixture();
    if (fixture) {
      const cloned = structuredClone(fixture.result);
      return displayRaceResult(card ? rewriteResultHorseNames(cloned, fixture.card.horses, card.horses) : cloned);
    }
    // Generate full ~280-tick deterministic frames from the shared engine so the mock replay
    // renders real gallops, stumbles, and commentary synced to today's conditions.
    if (card) {
      const seed = getOrCreateLocalMockSeed(card.horses);
      const effects = {
        carrots: crowd?.carrots ?? [0, 0, 0, 0, 0, 0],
        bells: crowd?.bells ?? [0, 0, 0, 0, 0, 0],
        players: crowd?.players,
      };
      const sim = simulateRace(card.horses, card.conditions, effects, seed, LOCAL_UNPREDICTABLE_TUNING);
      const why = explainRace(sim, {
        horses: card.horses,
        conditions: card.conditions,
        effects,
        seed,
        tuning: LOCAL_UNPREDICTABLE_TUNING,
      });
      return displayRaceResult({
        ...sim,
        day,
        ...(why.length > 0 ? { why } : {}),
        myPoints: (resultMock as RaceResult).myPoints,
        myPlace: (resultMock as RaceResult).myPlace,
      });
    }
    return displayRaceResult(structuredClone(resultMock) as RaceResult);
  }
  const res = await fetch(`/api/result/${day}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Failed to load race result');
  return displayRaceResult(await res.json() as RaceResult);
}

export async function fetchLeaderboard(): Promise<Leaderboard> {
  if (USE_MOCK) {
    const cloned = structuredClone(leaderboardMock) as Leaderboard;
    const extraSeason = [
      { user: 'RailRunner42', points: 170, winners: 2 },
      { user: 'SaddleUpLou', points: 155, winners: 1 },
      { user: 'SilksAndSpurs', points: 140, winners: 1 },
      { user: 'ClosingKick', points: 128, winners: 1 },
      { user: 'PaddockHawk', points: 112, winners: 1 },
      { user: 'MudTrackMax', points: 98, winners: 0 },
      { user: 'PhotofinishPat', points: 84, winners: 0 },
      { user: 'FurlongFox', points: 72, winners: 0 },
      { user: 'GateBreakBen', points: 64, winners: 0 },
      { user: 'TurfTempo', points: 51, winners: 0 },
    ];
    for (const item of extraSeason) {
      if (cloned.season.length >= 10) break;
      if (!cloned.season.some((entry) => entry.user === item.user)) {
        cloned.season.push(item);
      }
    }
    const extraSharpest = [
      { user: 'MudLover', hitRate: 60, top3: 6, races: 10, perRace: 21.0 },
      { user: 'PixelJockey', hitRate: 58, top3: 7, races: 12, perRace: 19.5 },
      { user: 'RailRunner42', hitRate: 55, top3: 6, races: 11, perRace: 18.2 },
      { user: 'SaddleUpLou', hitRate: 50, top3: 5, races: 10, perRace: 17.5 },
      { user: 'SilksAndSpurs', hitRate: 45, top3: 5, races: 11, perRace: 16.4 },
      { user: 'ClosingKick', hitRate: 42, top3: 5, races: 12, perRace: 15.1 },
      { user: 'PaddockHawk', hitRate: 40, top3: 4, races: 10, perRace: 14.3 },
      { user: 'MudTrackMax', hitRate: 36, top3: 4, races: 11, perRace: 13.0 },
      { user: 'PhotofinishPat', hitRate: 33, top3: 3, races: 9, perRace: 11.8 },
      { user: 'FurlongFox', hitRate: 30, top3: 3, races: 10, perRace: 10.9 },
      { user: 'GateBreakBen', hitRate: 27, top3: 3, races: 11, perRace: 9.8 },
      { user: 'TurfTempo', hitRate: 25, top3: 2, races: 8, perRace: 9.1 },
    ];
    if (!cloned.sharpest) cloned.sharpest = [];
    for (const item of extraSharpest) {
      if (cloned.sharpest.length >= 10) break;
      if (!cloned.sharpest.some((entry) => entry.user === item.user)) {
        cloned.sharpest.push(item);
      }
    }
    if (cloned.me && !cloned.me.user) {
      cloned.me.user = 'Trickstreet955';
    }
    cloned.horses = (cloned.horses ?? []).map((h, i) => ({
      ...h,
      races: typeof h.races === 'number' ? h.races : Math.max(h.wins + h.top3 + 3, 12 - i),
    }));
    // Preview: a few guests that have raced, like the server sends (top 10, best first).
    if (!cloned.horses.some((h) => h.guest)) {
      cloned.horses.push(
        { horseId: 0, guest: 'kite-runner', name: 'Kite Runner', silk: '#E4492E', wins: 2, top3: 3, races: 4 },
        { horseId: 0, guest: 'velvet-relay', name: 'Velvet Relay', silk: '#53B5D5', wins: 1, top3: 2, races: 3 },
        { horseId: 0, guest: 'marble-riot', name: 'Marble Riot', silk: '#CE4F91', wins: 0, top3: 1, races: 2 },
      );
      cloned.horses.sort((a, b) => b.wins - a.wins || b.top3 - a.top3 || a.races - b.races);
      cloned.horses = cloned.horses.slice(0, 10);
    }
    return cloned;
  }
  const res = await fetch('/api/leaderboard');
  if (!res.ok) return { season: [], horses: [] };
  return res.json();
}

const STORAGE_MOCK_FLAIR_KEY = 'daily_derby_mock_flair_v1';

export async function fetchFlairPreference(): Promise<{ enabled: boolean; available: boolean }> {
  if (USE_MOCK) {
    try {
      return { enabled: window.localStorage.getItem(STORAGE_MOCK_FLAIR_KEY) === 'true', available: true };
    } catch {
      return { enabled: false, available: true };
    }
  }
  try {
    const res = await fetch('/api/flair');
    if (res.status === 404 || res.status === 501) return { enabled: false, available: false };
    if (!res.ok) return { enabled: false, available: false };
    const data = (await res.json()) as { enabled?: boolean };
    return { enabled: Boolean(data?.enabled), available: true };
  } catch {
    return { enabled: false, available: false };
  }
}

export async function updateFlairPreference(
  enabled: boolean
): Promise<{ enabled: boolean; available: boolean; message?: string }> {
  if (USE_MOCK) {
    try {
      window.localStorage.setItem(STORAGE_MOCK_FLAIR_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
    return {
      enabled,
      available: true,
      message: enabled ? 'Top Tipster flair enabled (preview)' : 'Top Tipster flair turned off (preview)',
    };
  }
  try {
    const res = await fetch('/api/flair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (res.status === 404 || res.status === 501) {
      return { enabled: false, available: false, message: 'Flair toggle will activate once server flair sync is live' };
    }
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Could not update flair preference');
    }
    return { enabled, available: true };
  } catch (err) {
    throw err instanceof Error ? err : new Error('Could not update flair preference');
  }
}

export async function postShareResult(
  day: number
): Promise<{ status: 'posted' | 'mock' | 'unavailable'; message: string }> {
  if (USE_MOCK) {
    return { status: 'mock', message: 'Posted reply to pinned results comment (preview)' };
  }
  const res = await fetch('/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day }),
  });
  if (res.status === 404 || res.status === 501) {
    return { status: 'unavailable', message: 'Copied result text (live comment sharing activates soon)' };
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not post result comment');
  }
  return { status: 'posted', message: 'Result posted as your Reddit reply!' };
}

/* ============================================================================
   STABLE SHOP: HAY CURRENCY, DAILY-LOCKED ACCESSORIES & USERNAME CLAIMS
   ============================================================================ */

export interface HorseCustomization {
  head?: { id: AccessoryId; by: string };
  neck?: { id: AccessoryId; by: string };
  hooves?: { id: AccessoryId; by: string };
  customName?: { name: string; by: string };
}

export interface StableState {
  hay: number;
  day: number;
  horses: Record<number, HorseCustomization>;
  myClaimedNameDay?: number;
  myStyledHorseIds?: number[];
  streak?: number;
  starterChestClaimed?: boolean;
  available: boolean;
}

export type StableClaimSlot = AccessorySlot | 'name';

const STORAGE_MOCK_STABLE_KEY = 'daily_derby_mock_stable_v1';

interface MockStableStore {
  hay: number;
  day: number;
  horses: Record<number, HorseCustomization>;
  myClaimedNameDay?: number;
  myStyledHorseIds: number[];
  streak?: number;
  awardedTipDay?: number;
  awardedResultDay?: number;
  starterChestClaimed?: boolean;
}

function loadMockStable(day: number): MockStableStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_MOCK_STABLE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockStableStore;
      if (parsed && typeof parsed.hay === 'number') {
        if (parsed.day !== day) {
          // Fresh race day: reset all daily horse slots while preserving Hay & cooldown!
          const fresh: MockStableStore = {
            hay: parsed.hay,
            day,
            horses: {
              2: { head: { id: 'flower_crown', by: 'u/TurfWizard' } },
            },
            myClaimedNameDay: parsed.myClaimedNameDay,
            myStyledHorseIds: [],
          };
          saveMockStable(fresh);
          return fresh;
        }
        return {
          ...parsed,
          horses: parsed.horses || {},
          myStyledHorseIds: Array.isArray(parsed.myStyledHorseIds) ? parsed.myStyledHorseIds : [],
        };
      }
    }
  } catch {
    // Ignore storage errors
  }

  // Default preview balance (680 Hay) + 1 community-styled horse so both open & locked states are visible
  const seeded: MockStableStore = {
    hay: 680,
    day,
    horses: {
      2: { head: { id: 'flower_crown', by: 'u/TurfWizard' } },
    },
    myStyledHorseIds: [],
  };
  saveMockStable(seeded);
  return seeded;
}

function saveMockStable(store: MockStableStore) {
  try {
    window.localStorage.setItem(STORAGE_MOCK_STABLE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors
  }
}

export function extractOutfitsFromStable(horses: Record<number, HorseCustomization>): Record<number, HorseOutfit> {
  const out: Record<number, HorseOutfit> = {};
  for (const [key, cust] of Object.entries(horses)) {
    const id = Number(key);
    if (!Number.isFinite(id) || !cust) continue;
    const outfit: HorseOutfit = {};
    if (cust.head) outfit.head = cust.head.id;
    if (cust.neck) outfit.neck = cust.neck.id;
    if (cust.hooves) outfit.hooves = cust.hooves.id;
    if (outfit.head || outfit.neck || outfit.hooves) {
      out[id] = outfit;
    }
  }
  return out;
}

export function getMockStableSnapshot(day: number): StableState | null {
  if (!USE_MOCK) return null;
  const s = loadMockStable(day);
  return {
    hay: s.hay,
    day: s.day,
    horses: s.horses,
    myClaimedNameDay: s.myClaimedNameDay,
    myStyledHorseIds: s.myStyledHorseIds,
    starterChestClaimed: Boolean(s.starterChestClaimed),
    available: true,
  };
}

export function awardMockHay(
  day: number,
  reason: 'tip' | 'result',
  amount: number
): { awarded: number; hay: number } {
  if (!USE_MOCK || amount <= 0) return { awarded: 0, hay: 0 };
  const store = loadMockStable(day);
  if (reason === 'tip' && store.awardedTipDay === day) {
    return { awarded: 0, hay: store.hay };
  }
  if (reason === 'result' && store.awardedResultDay === day) {
    return { awarded: 0, hay: store.hay };
  }
  store.hay += amount;
  if (reason === 'tip') {
    store.awardedTipDay = day;
    store.streak = Math.max(1, (store.streak ?? 0) + 1);
  }
  if (reason === 'result') store.awardedResultDay = day;
  saveMockStable(store);
  return { awarded: amount, hay: store.hay };
}

export async function fetchStableState(day: number): Promise<StableState> {
  if (USE_MOCK) {
    const fixture = await loadActiveFixture();
    if (fixture) {
      return {
        hay: typeof fixture.stable?.hay === 'number' ? fixture.stable.hay : 50,
        day: typeof fixture.stable?.day === 'number' ? fixture.stable.day : day,
        horses: fixture.stable?.horses ?? {},
        myClaimedNameDay: fixture.stable?.myClaimedNameDay,
        myStyledHorseIds: fixture.stable?.myStyledHorseIds ?? [],
        streak: typeof fixture.stable?.streak === 'number' ? fixture.stable.streak : 0,
        available: true,
      };
    }
    const store = loadMockStable(day);
    return {
      hay: store.hay,
      day: store.day,
      horses: store.horses,
      myClaimedNameDay: store.myClaimedNameDay,
      myStyledHorseIds: store.myStyledHorseIds,
      streak: store.streak ?? 0,
      starterChestClaimed: Boolean(store.starterChestClaimed),
      available: true,
    };
  }
  try {
    const res = await fetch(`/api/stable?day=${encodeURIComponent(String(day))}`);
    if (res.status === 404 || res.status === 501) {
      return { hay: 0, day, horses: {}, available: false };
    }
    if (!res.ok) {
      return { hay: 0, day, horses: {}, available: false };
    }
    const data = (await res.json()) as Partial<StableState>;
    return {
      hay: typeof data.hay === 'number' ? data.hay : 0,
      day: typeof data.day === 'number' ? data.day : day,
      horses: data.horses ?? {},
      myClaimedNameDay: data.myClaimedNameDay,
      myStyledHorseIds: data.myStyledHorseIds ?? [],
      streak: typeof data.streak === 'number' ? data.streak : undefined,
      starterChestClaimed: Boolean(data.starterChestClaimed),
      available: true,
    };
  } catch {
    return { hay: 0, day, horses: {}, available: false };
  }
}

export async function claimStableItem(payload: {
  day: number;
  horseId: number;
  slot: StableClaimSlot;
  accessoryId?: AccessoryId;
  userHandle?: string;
}): Promise<StableState> {
  if (USE_MOCK) {
    const store = loadMockStable(payload.day);
    const by = payload.userHandle || 'u/Tipster';
    const current = store.horses[payload.horseId] ?? {};

    if (payload.slot === 'name') {
      if (current.customName) {
        throw new Error(`Already claimed today by ${current.customName.by}`);
      }
      if (
        typeof store.myClaimedNameDay === 'number' &&
        payload.day === store.myClaimedNameDay
      ) {
        throw new Error('You have already claimed a name today');
      }
      if (store.hay < NAME_CLAIM_COST_HAY) {
        throw new Error(`Need ${NAME_CLAIM_COST_HAY} Hay to claim a horse name`);
      }
      const cleanName = by.replace(/^u\//i, '');
      store.hay -= NAME_CLAIM_COST_HAY;
      store.myClaimedNameDay = payload.day;
      store.horses[payload.horseId] = {
        ...current,
        customName: { name: cleanName, by },
      };
      saveMockStable(store);
      return {
        hay: store.hay,
        day: store.day,
        horses: store.horses,
        myClaimedNameDay: store.myClaimedNameDay,
        myStyledHorseIds: store.myStyledHorseIds,
        streak: store.streak ?? 0,
        available: true,
      };
    }

    const acc = payload.accessoryId ? ACCESSORY_BY_ID[payload.accessoryId] : undefined;
    if (!acc || acc.slot !== payload.slot) {
      throw new Error('Invalid accessory selection');
    }
    if (current[payload.slot]) {
      throw new Error(`Slot already styled today by ${current[payload.slot]!.by}`);
    }
    if (
      store.myStyledHorseIds.length > 0 &&
      !store.myStyledHorseIds.includes(payload.horseId)
    ) {
      throw new Error(`You can style 1 horse per race day (Horse #${store.myStyledHorseIds[0]})`);
    }
    if (store.hay < acc.costHay) {
      throw new Error(`Need ${acc.costHay} Hay for ${acc.name}`);
    }

    store.hay -= acc.costHay;
    if (!store.myStyledHorseIds.includes(payload.horseId)) {
      store.myStyledHorseIds.push(payload.horseId);
    }
    store.horses[payload.horseId] = {
      ...current,
      [payload.slot]: { id: acc.id, by },
    };
    saveMockStable(store);
    return {
      hay: store.hay,
      day: store.day,
      horses: store.horses,
      myClaimedNameDay: store.myClaimedNameDay,
      myStyledHorseIds: store.myStyledHorseIds,
      streak: store.streak ?? 0,
      available: true,
    };
  }

  const res = await fetch('/api/stable/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: payload.day,
      horseId: payload.horseId,
      slot: payload.slot,
      accessoryId: payload.accessoryId,
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not claim stable customization');
  }
  const data = (await res.json()) as Partial<StableState>;
  return {
    hay: typeof data.hay === 'number' ? data.hay : 0,
    day: typeof data.day === 'number' ? data.day : payload.day,
    horses: data.horses ?? {},
    myClaimedNameDay: data.myClaimedNameDay,
    myStyledHorseIds: data.myStyledHorseIds ?? [],
    streak: typeof data.streak === 'number' ? data.streak : undefined,
    starterChestClaimed: typeof data.starterChestClaimed === 'boolean' ? data.starterChestClaimed : undefined,
    available: true,
  };
}

export async function claimStarterChest(day: number): Promise<{ claimed: boolean; state: StableState }> {
  if (USE_MOCK) {
    const store = loadMockStable(day);
    if (store.starterChestClaimed) {
      return {
        claimed: false,
        state: {
          hay: store.hay,
          day: store.day,
          horses: store.horses,
          myClaimedNameDay: store.myClaimedNameDay,
          myStyledHorseIds: store.myStyledHorseIds,
          streak: store.streak ?? 0,
          starterChestClaimed: true,
          available: true,
        },
      };
    }
    store.starterChestClaimed = true;
    store.hay += STARTER_CHEST_HAY;
    saveMockStable(store);
    return {
      claimed: true,
      state: {
        hay: store.hay,
        day: store.day,
        horses: store.horses,
        myClaimedNameDay: store.myClaimedNameDay,
        myStyledHorseIds: store.myStyledHorseIds,
        streak: store.streak ?? 0,
        starterChestClaimed: true,
        available: true,
      },
    };
  }

  const res = await fetch('/api/stable/starter-chest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not claim starter chest');
  }
  const data = (await res.json()) as { claimed?: boolean; state?: Partial<StableState> };
  const s = data.state ?? {};
  return {
    claimed: Boolean(data.claimed),
    state: {
      hay: typeof s.hay === 'number' ? s.hay : 0,
      day: typeof s.day === 'number' ? s.day : day,
      horses: s.horses ?? {},
      myClaimedNameDay: s.myClaimedNameDay,
      myStyledHorseIds: s.myStyledHorseIds ?? [],
      streak: typeof s.streak === 'number' ? s.streak : undefined,
      starterChestClaimed: true,
      available: true,
    },
  };
}

export interface SaveModHorseSetupPayload {
  horseId: number;
  reset?: boolean;
  name?: string;
  coat?: string;
  silk?: string;
  eyeColor?: string;
  eyeStyle?: 'classic' | 'glowing' | 'starry' | 'fierce';
  bootColor?: string;
  /** Legacy preview callers may still supply this; the server ignores builds. */
  build?: string;
}

export interface SaveModHorseSetupResult {
  ok: boolean;
  pendingHorses?: RaceCard['pendingHorses'];
  appliedImmediately?: boolean;
  winRates?: number[];
  message?: string;
}

export async function saveModHorseSetup(
  payload: SaveModHorseSetupPayload
): Promise<SaveModHorseSetupResult> {
  if (USE_MOCK) {
    const all = loadMockModHorseSetups();
    if (payload.reset) {
      delete all[payload.horseId];
    } else {
      all[payload.horseId] = {
        name: payload.name,
        coat: payload.coat,
        silk: payload.silk,
        eyeColor: payload.eyeColor,
        eyeStyle: payload.eyeStyle,
        bootColor: payload.bootColor,
      };
    }
    try {
      window.localStorage.setItem(STORAGE_MOCK_MOD_SETUP_KEY, JSON.stringify(all));
    } catch {
      // Ignore storage errors
    }
    return {
      ok: true,
      appliedImmediately: true,
      message: payload.reset ? 'Reset to default horse.' : 'Saved! Applied live in local preview.',
    };
  }

  const res = await fetch('/api/mod/horse-setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not save horse setup');
  }
  return res.json();
}
