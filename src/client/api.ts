// Client data adapter - uses mock JSON until backend integration (Nov 30)
import type { RaceCard, CrowdView, RaceResult, Leaderboard, Tip } from '../shared/types.js';
import { simulateRace } from '../shared/engine.js';
import { explainRace } from '../shared/why.js';
import { forecastFor } from '../shared/forecast.js';
import { BUILDS } from '../shared/builds.js';
import { ROSTER } from '../shared/roster.js';
import {
  ACCESSORY_BY_ID,
  NAME_CLAIM_COST_HAY,
  type AccessoryId,
  type AccessorySlot,
  type HorseOutfit,
} from './sprites/accessories.js';
import todayMock from '../../mock/today.json' with { type: 'json' };
import crowdMock from '../../mock/crowd.json' with { type: 'json' };
import resultMock from '../../mock/result.json' with { type: 'json' };
import leaderboardMock from '../../mock/leaderboard.json' with { type: 'json' };

// Mock data only in the local `npm run dev:ui` preview; the Reddit build (`vite build`) always uses the real server.
const USE_MOCK = import.meta.env.DEV;
export const IS_MOCK_MODE = USE_MOCK;

const STORAGE_MOCK_WATCHED_PREFIX = 'daily_derby_mock_watched_v1_day_';
const STORAGE_MOCK_MOD_SETUP_KEY = 'daily_derby_mock_mod_setup_v1';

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
    const b = s.build ? BUILDS.find((x) => x.id === s.build) : undefined;
    return {
      ...h,
      ...(s.name ? { name: s.name } : {}),
      ...(s.coat ? { coat: s.coat } : {}),
      ...(s.silk ? { silk: s.silk } : {}),
      ...(s.eyeColor ? { eyeColor: s.eyeColor } : {}),
      ...(s.eyeStyle ? { eyeStyle: s.eyeStyle } : {}),
      ...(s.bootColor ? { bootColor: s.bootColor } : {}),
      ...(b
        ? {
            speed: b.speed,
            stamina: b.stamina,
            mud: b.mud,
            snow: b.snow,
            night: b.night,
            nerves: b.nerves,
            type: b.label,
          }
        : {}),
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
      return applyMockModSetupsToCard(card);
    }
    const card = upgradeLegacyTodayMockNames(structuredClone(todayMock) as unknown as RaceCard);
    const statusParam = params.get('status');
    if (statusParam === 'finished' || statusParam === 'closed') {
      card.status = statusParam;
    }
    if (card.status === 'closed') {
      card.closesAt = Date.now() - 1000;
    }
    const watchedKey = `${STORAGE_MOCK_WATCHED_PREFIX}${card.day}`;
    if (params.get('watched') === 'false') {
      try {
        window.localStorage.removeItem(watchedKey);
      } catch {
        // Ignore storage errors
      }
    }
    if (card.status === 'finished') {
      try {
        card.watched = window.localStorage.getItem(watchedKey) === 'true';
      } catch {
        card.watched = false;
      }
    }
    card.forecast = forecastFor(card.day + 1, 20261201 + card.day + 1);
    return applyMockModSetupsToCard(card);
  }
  const res = await fetch('/api/today');
  if (!res.ok) throw new Error('Failed to load today race card');
  return res.json();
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

/**
 * Fetches community crowd shares. Returns null if the server responds 403
 * (crowd picks stay hidden until the player locks in their tip).
 */
export async function fetchCrowd(day: number): Promise<CrowdView | null> {
  if (USE_MOCK) {
    const fixture = await loadActiveFixture();
    if (fixture) return structuredClone(fixture.crowd);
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

export async function fetchResult(day: number, card?: RaceCard, crowd?: CrowdView | null): Promise<RaceResult | null> {
  if (USE_MOCK) {
    const fixture = await loadActiveFixture();
    if (fixture) {
      const cloned = structuredClone(fixture.result);
      return card ? rewriteResultHorseNames(cloned, fixture.card.horses, card.horses) : cloned;
    }
    // Generate full ~280-tick deterministic frames from the shared engine so the mock replay
    // renders real gallops, stumbles, and commentary synced to today's conditions.
    if (card) {
      const effects = {
        carrots: crowd?.carrots ?? [0, 0, 0, 0, 0, 0],
        bells: crowd?.bells ?? [0, 0, 0, 0, 0, 0],
      };
      const seed = 20261201 + day;
      const sim = simulateRace(card.horses, card.conditions, effects, seed);
      const why = explainRace(sim, { horses: card.horses, conditions: card.conditions, effects, seed });
      return {
        ...sim,
        day,
        ...(why.length > 0 ? { why } : {}),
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
        payload.day - store.myClaimedNameDay < 3
      ) {
        const readyDay = store.myClaimedNameDay + 3;
        throw new Error(`Name cooldown active (available Day ${String(readyDay).padStart(2, '0')})`);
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
    available: true,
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
  build?: string;
}

export interface SaveModHorseSetupResult {
  ok: boolean;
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
        build: payload.build,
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
