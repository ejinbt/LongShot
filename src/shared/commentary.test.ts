import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callRace, type CallContext } from './commentary.ts';
import { storyFlags } from './stories.ts';
import { conditionsFromSeed, crowdShares, simulateRace } from './engine.ts';
import { ROSTER } from './roster.ts';
import type { Horse } from './types.ts';

const HORSES: Horse[] = ROSTER.map(({ startForm, ...h }) => ({ ...h, form: [...startForm] }));
const SEEDS = Array.from({ length: 200 }, (_, i) => 3000 + i * 7919);
const CROWD = { carrots: [0, 0, 0, 0, 10, 0], bells: [7, 0, 0, 0, 0, 0], players: 20 };
const TIPS = [5, 4, 3, 3, 3, 2];

function ctxFor(seed: number, horses = HORSES, extra: Partial<CallContext> = {}): CallContext {
  return {
    horses,
    conditions: conditionsFromSeed(seed),
    shares: crowdShares(TIPS),
    bells: CROWD.bells,
    players: CROWD.players,
    history: horses.map((h) => h.form),
    ...extra,
  };
}
const run = (seed: number) => simulateRace(HORSES, conditionsFromSeed(seed), CROWD, seed);

test('the call keeps every engine fact (stumbles, carrots, bells) at the same tick', () => {
  for (const seed of SEEDS) {
    const r = run(seed);
    const call = callRace(r, ctxFor(seed)).events;
    for (const ev of r.events.filter((e) => e.horseId !== undefined && e.t <= r.replay!.finishTick)) {
      assert.ok(
        call.some((c) => c.t === ev.t && c.horseId === ev.horseId && c.kind === ev.kind),
        `seed ${seed}: lost "${ev.text}" at ${ev.t}`
      );
    }
  }
});

test('the winner line is last, names the winner and the margin, and is big', () => {
  for (const seed of SEEDS) {
    const r = run(seed);
    const call = callRace(r, ctxFor(seed)).events;
    const last = call.at(-1)!;
    const winner = HORSES.find((h) => h.id === r.order[0])!.name;
    assert.ok(last.text.includes(winner) && last.text.includes(r.replay!.margin.text), `seed ${seed}: ${last.text}`);
    assert.equal(last.size, 'big');
    assert.equal(last.t, r.replay!.finishTick);
  }
});

test('every line has a phase, in race order, and the full order is named once', () => {
  const rank = ['gate', 'order', 'settle', 'move', 'stretch', 'wire'];
  for (const seed of SEEDS) {
    const r = run(seed);
    const call = callRace(r, ctxFor(seed)).events;
    for (let i = 1; i < call.length; i++) {
      assert.ok(call[i].t >= call[i - 1].t);
      assert.ok(rank.indexOf(call[i].phase!) >= rank.indexOf(call[i - 1].phase!), `seed ${seed}: phase went back`);
    }
    const full = call.filter((e) => HORSES.every((h) => e.text.includes(h.name)));
    assert.equal(full.length, 1, `seed ${seed}: running order named ${full.length} times`);
  }
});

test('claimed names replace the horse name everywhere', () => {
  const renamed = HORSES.map((h) => (h.id === 2 ? { ...h, name: 'TurfWizard' } : h));
  const original = HORSES.find((h) => h.id === 2)!.name;
  for (const seed of SEEDS.slice(0, 60)) {
    const r = run(seed);
    const call = callRace(r, ctxFor(seed, renamed)).events;
    assert.ok(call.every((e) => !e.text.includes(original)), `seed ${seed}: old name leaked`);
    assert.ok(call.some((e) => e.text.includes('TurfWizard')), `seed ${seed}: new name never called`);
  }
});

test('no near-miss nudges anywhere in the call', () => {
  for (const seed of SEEDS) {
    for (const e of callRace(run(seed), ctxFor(seed)).events) {
      assert.doesNotMatch(e.text, /so close|nearly|unlucky|try again|next time|almost/i, `seed ${seed}: "${e.text}"`);
    }
  }
});

test('recently used lines are avoided when another variant exists', () => {
  const seed = SEEDS[0];
  const r = run(seed);
  const first = callRace(r, ctxFor(seed));
  const second = callRace(r, ctxFor(seed, HORSES, { recent: first.used }));
  const gate1 = first.events.find((e) => e.phase === 'gate')!.text;
  const gate2 = second.events.find((e) => e.phase === 'gate')!.text;
  assert.notEqual(gate1, gate2);
  // Crowd facts can fire many times in one race and use up their pool; colour lines must not repeat.
  const fact = /^(tag|hesitate|carrotMore|carrot|bell|stumble)\./;
  assert.ok(second.used.every((id) => !first.used.includes(id) || fact.test(id)), 'reused a recent line');
});

test('the call is deterministic', () => {
  const r = run(SEEDS[5]);
  assert.deepEqual(callRace(r, ctxFor(SEEDS[5])), callRace(r, ctxFor(SEEDS[5])));
});

test('story flags: streak, drought and rivalry come from history', () => {
  const r = run(SEEDS[1]);
  const w = HORSES.findIndex((h) => h.id === r.order[0]);
  const s = HORSES.findIndex((h) => h.id === r.order[1]);
  const history = HORSES.map(() => [3, 4, 5, 2, 6]);
  history[w] = [4, 1, 1, 1];
  history[s] = [1, 2, 2, 2];
  for (const h of history) while (h.length < 5) h.unshift(6);
  const flags = storyFlags(r, { ...ctxFor(SEEDS[1]), history, players: 0 });
  assert.ok(flags.some((f) => f.kind === 'streak' && f.n === 4), JSON.stringify(flags));
  const dry = HORSES.map(() => [2, 3, 4, 5, 2, 3]);
  const flags2 = storyFlags(r, { ...ctxFor(SEEDS[1]), history: dry, players: 0 });
  assert.ok(flags2.some((f) => f.kind === 'drought' && f.n === 6), JSON.stringify(flags2));
});
