// src/shared/paddock.ts — Pre-race flavour for the card: 0-2 storyline HEADLINES and a Paddock Report MOOD per horse.
// Pure and deterministic (seeded). Everything is TRUE: headlines come from real past results only (never the
// starter backstory, never today's crowd picks, which stay hidden before the race); moods come from how
// today's conditions really suit the horse (the same fits the engine uses).

import { hashString, mulberry32, type Conditions } from './engine.ts';
import type { Horse } from './types.ts';

const MAX_HEADLINES = 2;
const STREAK_MIN = 2; // "goes for 3 in a row" needs 2 straight wins
const DROUGHT_RACES = 5;
const RIVAL_MIN_MEETINGS = 5;
const GOING = { muddy: 'Mud', snow: 'Snow', night: 'Under the lights' } as const;
const FIT_KEY = { muddy: 'mud', snow: 'snow', night: 'night' } as const;
const DIST_WORD = { sprint: 'sprint', mile: 'mile', marathon: 'marathon' } as const;

type Pool = readonly string[];
const pickFrom = (rand: () => number, pool: Pool) => pool[Math.floor(rand() * pool.length)];
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

// ---------- Headlines ----------

/**
 * Today's storylines, strongest first (at most 2).
 * `history[i]` = horse i's REAL finishing places, oldest first, all the same length (aligned by race).
 * 0 = the horse sat that race out (a guest ran in its lane): skipped for streaks, droughts and head-to-heads.
 */
export function headlines(horses: readonly Horse[], conditions: Conditions, history: readonly number[][], seed: number): string[] {
  const rand = mulberry32(hashString(`headlines:${seed}`));
  const out: { score: number; text: string }[] = [];

  horses.forEach((h, i) => {
    const past = (history[i] ?? []).filter((p) => p > 0);
    let streak = 0;
    for (let k = past.length - 1; k >= 0 && past[k] === 1; k--) streak++;
    if (streak >= STREAK_MIN) {
      out.push({ score: 100 + streak, text: fill(pickFrom(rand, ['{H} goes for {n} in a row', '{H} is chasing win number {n} on the trot', 'Can anyone stop {H}? {n} straight is on']), { H: h.name, n: streak + 1 }) });
    }
    const lastWin = past.lastIndexOf(1);
    const since = lastWin < 0 ? past.length : past.length - 1 - lastWin;
    if (since >= DROUGHT_RACES) {
      out.push({ score: 50 + since, text: fill(pickFrom(rand, ["{H} hasn't won in {n} races", '{n} races without a win for {H}', '{H} is due: no win in {n} races']), { H: h.name, n: since }) });
    }
  });

  // Rivalry: the closest head-to-head among pairs that have met often enough.
  let rival: { a: number; b: number; wa: number; wb: number } | null = null;
  for (let a = 0; a < horses.length; a++) {
    for (let b = a + 1; b < horses.length; b++) {
      const pa = history[a] ?? [];
      const pb = history[b] ?? [];
      const len = Math.min(pa.length, pb.length);
      let wa = 0;
      let wb = 0;
      for (let k = 1; k <= len; k++) {
        const x = pa[pa.length - k];
        const y = pb[pb.length - k];
        if (!x || !y) continue; // one of them sat this race out
        if (x < y) wa++;
        else wb++;
      }
      if (wa + wb < RIVAL_MIN_MEETINGS) continue;
      const gap = Math.abs(wa - wb);
      if (gap <= 1 && (!rival || gap < Math.abs(rival.wa - rival.wb))) rival = { a, b, wa, wb };
    }
  }
  if (rival) {
    const [lead, trail, wl, wt] = rival.wa >= rival.wb ? [rival.a, rival.b, rival.wa, rival.wb] : [rival.b, rival.a, rival.wb, rival.wa];
    const text = wl === wt ? `${horses[lead].name} and ${horses[trail].name} are level at ${wl}-${wt} head to head` : `${horses[lead].name} leads ${horses[trail].name} ${wl}-${wt} head to head`;
    out.push({ score: 40, text });
  }

  // Today's conditions: who loves (or hates) the going. Always available, so there is a story from Day 1.
  const fit = conditions.track === 'dry' ? undefined : FIT_KEY[conditions.track];
  if (fit) {
    const lovers = horses.filter((h) => h[fit] === 'loves').map((h) => h.name);
    const going = GOING[conditions.track as keyof typeof GOING];
    if (lovers.length) out.push({ score: 20, text: `${going} today: ${list(lovers)} ${lovers.length === 1 ? 'loves' : 'love'} it` });
  } else {
    const word = DIST_WORD[conditions.dist];
    if (conditions.dist === 'sprint') out.push({ score: 10, text: `A dry ${word}: raw speed counts today` });
    else if (conditions.dist === 'marathon') out.push({ score: 10, text: `A dry ${word}: stamina counts today` });
    else out.push({ score: 5, text: `A dry ${word}: a fair test for everyone` });
  }
  if (conditions.crowd === 'loud') {
    const nervous = horses.filter((h) => h.nerves === 'nervous').map((h) => h.name);
    if (nervous.length) out.push({ score: 8, text: `A loud crowd today, bad news for ${list(nervous)}` });
  }

  return out.sort((x, y) => y.score - x.score).slice(0, MAX_HEADLINES).map((h) => h.text);
}

// ---------- Paddock Report ----------

/** How today suits each horse, as one Paddock Report line (index-aligned with `horses`). */
export function moods(horses: readonly Horse[], conditions: Conditions, seed: number): string[] {
  const rand = mulberry32(hashString(`moods:${seed}`));
  return horses.map((h) => moodOf(h, conditions, rand));
}

function moodOf(h: Horse, c: Conditions, rand: () => number): string {
  // Reasons, each with a weight: + suits, - doesn't. Same factors the engine uses.
  const reasons: { w: number; text: string }[] = [];
  const fit = c.track === 'dry' ? undefined : FIT_KEY[c.track];
  const going = c.track === 'muddy' ? 'the mud' : c.track === 'snow' ? 'the snow' : 'the night lights';
  if (fit && h[fit] === 'loves') reasons.push({ w: 2, text: `loves ${going}` });
  if (fit && h[fit] === 'hates') reasons.push({ w: -2, text: `hates ${going}` });
  if (c.dist === 'sprint' && h.speed >= 4) reasons.push({ w: 1, text: 'built for a sprint' });
  if (c.dist === 'sprint' && h.speed <= 2) reasons.push({ w: -1, text: 'too slow for a sprint' });
  if (c.dist === 'marathon' && h.stamina >= 4) reasons.push({ w: 1, text: 'will stay the marathon' });
  if (c.dist === 'marathon' && h.stamina <= 2) reasons.push({ w: -1, text: 'may not last a marathon' });
  if (h.nerves === 'nervous' && c.crowd === 'loud') reasons.push({ w: -1, text: 'jumpy with a loud crowd' });

  const score = reasons.reduce((s, r) => s + r.w, 0);
  const why = reasons.sort((a, b) => Math.abs(b.w) - Math.abs(a.w)).slice(0, 2).map((r) => r.text);
  const lead =
    score >= 2 ? pickFrom(rand, ['Bright-eyed and eager', 'On their toes and ready', 'Looks a picture'])
    : score === 1 ? pickFrom(rand, ['Settled and happy', 'Looks well', 'Calm and focused'])
    : score === 0 && reasons.length ? pickFrom(rand, ['Mixed signals', 'Could go either way', 'Hard to call'])
    : score === 0 ? pickFrom(rand, ['Quiet in the paddock', 'Hard to read today', 'Steady, nothing to see'])
    : score === -1 ? pickFrom(rand, ['A little uneasy', 'Tail swishing', 'Not quite settled'])
    : pickFrom(rand, ['Sweating up', 'Unhappy in the paddock', 'Ears pinned back']);
  return why.length ? `${lead}: ${joinReasons(why)}.` : `${lead}.`;
}

function joinReasons(r: string[]): string {
  if (r.length === 2 && Math.sign(weightOf(r[0])) !== Math.sign(weightOf(r[1]))) return `${r[0]}, but ${r[1]}`;
  return r.join(' and ');
}
// Reason texts carry their sign in their wording; this recovers it for "but" vs "and".
function weightOf(text: string): number {
  return /^(loves|built|will stay)/.test(text) ? 1 : -1;
}

function list(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
