// src/shared/commentary.ts — The race call. Turns a finished race into commentary shaped like a real call:
// gate, the full order once, settling, the move, the stretch, the wire with a story tag line.
// Pure and deterministic (seeded). Facts (stumbles, carrot and bell moments) come from the engine's events;
// this only words them. Never dramatises the player's own pick (no "so close" lines).

import { mulberry32, hashString } from './engine.ts';
import { storyFlags, type StoryContext, type StoryFlag } from './stories.ts';
import type { RaceEvent, RaceResult, ReplayPhase } from './types.ts';

export type CallContext = StoryContext & {
  /** Line ids used in the last few days: avoided when another variant is available. */
  recent?: readonly string[];
};

export type RaceCall = { events: RaceEvent[]; used: string[]; flags: StoryFlag[] };

const LENGTH_UNITS = 16;
const LEAD_CALL_GAP = 20; // ticks between two lead-change calls

type Pool = readonly string[];
const P: Record<string, Pool> = {
  gate: [
    "And they're off{where}!",
    'The gates fly open{where}!',
    "They're away{where}!",
    'And away they go{where}!',
    "We're racing{where}!",
    'Off they go{where}, all six away!',
    'The stalls open{where} and they break!',
    "The bell, the gates, and they're running{where}!",
  ],
  broke: [
    '{H} breaks smartly.',
    '{H} is quickest away.',
    '{H} flies out of the gate.',
    '{H} jumps best of all.',
    '{H} is first to find stride.',
    '{H} pings the start.',
    'Sharp start from {H}.',
    '{H} is out like a shot.',
  ],
  slow: [
    '{H} is slowly away.',
    '{H} misses the break.',
    '{H} fumbles the start.',
    'A slow start for {H}.',
    '{H} is last to leave.',
    '{H} is caught flat-footed.',
    '{H} lands running, but late.',
    "{H} wasn't ready for that.",
  ],
  order: [
    '{1} leads from {2}, {3}, {4}, {5}, and {6} brings up the rear.',
    'It is {1} in front, then {2}, {3}, {4} and {5}, with {6} last.',
    '{1} sets the pace. {2} next, then {3}, {4}, {5}, and {6} at the back.',
    'Early order: {1}, {2}, {3}, {4}, {5}, {6}.',
    '{1} takes them along from {2} and {3}. {4} and {5} follow, {6} trails.',
    'Leading is {1}, chased by {2}, {3}, {4}, {5}, and {6} last of all.',
    '{1} on the front end, {2} and {3} close up, {4}, {5}, then {6}.',
    'Settling in: {1} leads {2}, {3}, {4}, {5}, {6}.',
  ],
  travelling: [
    '{H} is travelling sweetly.',
    '{H} is going very easily in front.',
    '{H} is bowling along.',
    '{H} looks full of running.',
    '{H} has them all on the stretch.',
    '{H} is enjoying this.',
    'Nothing is going better than {H}.',
    '{H} is cruising.',
  ],
  pushed: [
    '{H} is already being pushed along.',
    '{H} is struggling to go the pace.',
    '{H} is off the bridle at the back.',
    '{H} is getting a reminder.',
    'Hard work for {H} already.',
    '{H} is toiling.',
    '{H} is losing touch.',
    "{H} doesn't look happy back there.",
  ],
  loves: [
    '{H} loves this {going} and it shows.',
    '{H} is skipping through the {going}.',
    '{H} is in their element on this {going}.',
    'This {going} suits {H} down to the ground.',
    '{H} is relishing the {going}.',
    '{H} handles the {going} better than anyone.',
    'The {going} is no problem for {H}.',
    '{H} was born for this {going}.',
  ],
  takeover: [
    '{H} takes over from {H2}!',
    '{H} goes past {H2}!',
    '{H} hits the front!',
    '{H} leads now!',
    'And {H} is in front!',
    '{H} grabs the lead from {H2}!',
    "{H} sweeps past {H2}, and {H} leads!",
    '{H} takes it up!',
  ],
  herecomes: [
    'Here comes {H}!',
    '{H} is making ground!',
    '{H} is on the move!',
    'Watch {H}, picking them off!',
    '{H} is flying!',
    'And {H} is coming with a run!',
    '{H} is eating up the ground!',
    "Look at {H} go!",
  ],
  locked: [
    'Final stretch! {H} and {H2}, locked together!',
    'Into the stretch, {H} and {H2} side by side!',
    'Down the stretch, {H} and {H2}, nothing between them!',
    'Final stretch! {H} with {H2} at the girth!',
    "It's {H} and {H2}, head to head!",
    'Into the final furlong, {H} and {H2} toe to toe!',
    '{H} and {H2}, stride for stride!',
    'Final stretch, and it is {H} versus {H2}!',
  ],
  clear: [
    'Final stretch! {H} kicks clear!',
    'Into the stretch, {H} is going away!',
    '{H} has a clear lead into the final furlong!',
    'Final stretch, {H} with daylight behind!',
    "{H} is running away with it!",
    'Final stretch, and {H} is clear!',
    '{H} puts the race to bed!',
    '{H} opens up!',
  ],
  digsin: [
    '{H} digs in!',
    '{H} fights back!',
    '{H} will not give in!',
    '{H} finds more!',
    '{H} battles on!',
    '{H} rallies!',
    '{H} answers the call!',
    '{H} keeps finding!',
  ],
  win: [
    '{H} wins by {margin}!',
    '{H} gets there by {margin}!',
    '{H} takes it by {margin}!',
    '{H}, by {margin}!',
    '{H} is the winner, by {margin}!',
    'It is {H}, by {margin}!',
    '{H} crosses the line first, by {margin}!',
    '{H} does it, by {margin}!',
  ],
  winClose: [
    '{H} holds on by {margin}!',
    '{H} just lasts, by {margin}!',
    '{H} gets up by {margin}!',
    '{H} hangs on by {margin}!',
    '{H} prevails by {margin}!',
    '{H} has it, by {margin}!',
    '{H} by {margin}, what a finish!',
    'Desperate finish, {H} by {margin}!',
  ],
  winEasy: [
    '{H} strolls home by {margin}!',
    '{H} wins easily, by {margin}!',
    '{H} hacks up by {margin}!',
    '{H} wins as they like, by {margin}!',
    '{H} in a canter, by {margin}!',
    '{H} is clear by {margin}!',
    'A romp! {H} by {margin}!',
    '{H} cruises home by {margin}!',
  ],
  closing: [
    '{H2} is closing fast on {H}!',
    '{H2} is coming at {H}!',
    'But here comes {H2} at {H}!',
    '{H2} is cutting the lead!',
    '{H} is tiring, {H2} is coming!',
    '{H2} is reeling {H} in!',
    'Watch {H2}, getting closer to {H}!',
    "{H2} is gaining on {H} with every stride!",
  ],
  photo: [
    "Photo finish! It's {H}, by {margin}!",
    'They hit the line together! The photo says {H}, by {margin}!',
    'On the nod! {H} gets it by {margin}!',
    "Too close to call... it's {H} by {margin}!",
  ],
  stumble: [
    '{H} takes a bad step and stumbles!',
    '{H} stumbles!',
    '{H} loses footing and stumbles!',
    'Trouble! {H} stumbles!',
    '{H} trips and stumbles!',
    '{H} slips and stumbles!',
    '{H} pecks and stumbles!',
    'Oh, {H} stumbles!',
  ],
  carrot: [
    '🥕 Carrot power! {H} finds a second wind!',
    '🥕 The carrots kick in for {H}!',
    "🥕 {H} is fuelled by the crowd's carrots!",
    '🥕 Second wind for {H}!',
    '🥕 {H} gets a carrot boost!',
    '🥕 Those carrots are paying off for {H}!',
    '🥕 {H} surges on carrot power!',
    '🥕 Crunch! {H} finds more!',
  ],
  carrotMore: [
    '🥕 More carrot power for {H}!',
    '🥕 {H} is still running on carrots!',
    '🥕 The carrots keep {H} going!',
    "🥕 {H} isn't tiring, thanks to the crowd!",
    '🥕 Still fresh! {H} keeps on going!',
    '🥕 {H} keeps the pace on carrots!',
    '🥕 Another carrot boost for {H}!',
    '🥕 Crunch! {H} keeps it up!',
  ],
  bell: [
    '🔔 The bell rings out! {H} spooks and stumbles!',
    '🔔 That bell has spooked {H}, and it stumbles!',
    '🔔 {H} jumps at the bell and stumbles!',
    '🔔 Ding ding! {H} is rattled and stumbles!',
    '🔔 {H} is startled by the bell, and stumbles!',
    '🔔 The bell! {H} stumbles!',
    '🔔 {H} spooks at the bell and stumbles!',
    '🔔 Bell! {H} stumbles badly!',
  ],
  hesitate: [
    '🔔 {H} hears the bell and hesitates!',
    '🔔 Ding! {H} checks its stride!',
    '🔔 {H} flinches at the bell!',
    '🔔 Bell! {H} slows for a moment!',
    '🔔 The crowd rings at {H}, and it hesitates!',
    '🔔 {H} is distracted by the bell!',
    '🔔 Ding ding! {H} loses a little ground!',
    '🔔 {H} pricks its ears at the bell and eases!',
  ],
};

/** Short tag lines put before the winner call, by story (most important first). */
const TAG: Record<StoryFlag['kind'], Pool> = {
  crowdCarried: ['The crowd carried that one!', 'Carrot power wins it!', 'The crowd willed it home!'],
  lightlyBacked: ['Barely anyone saw that coming!', 'What a shock!', 'The long shot does it!'],
  mostBelled: ['Ring all you like!', 'The bells could not stop it!', 'So much for the bells!'],
  streak: ['{n} in a row!', 'Make it {n} straight!', 'Win number {n} on the trot!'],
  drought: ['{n} races of waiting, over!', 'The drought is over!', 'At long last!'],
  specialist: ['Built for the {going}!', 'A {going} specialist!', 'Loves the {going}!'],
  rival: ['{w}-{l} now against {R}!', 'That makes it {w}-{l} against {R}!', 'Score that {w}-{l} against {R}!'],
  favourite: ['No surprises!', 'The favourite delivers!', 'Just as the crowd said!'],
};

const WHERE = { dry: '', muddy: ' through the mud', snow: ' into the snow', night: ' under the lights' } as const;
const GOING = { muddy: 'mud', snow: 'snow', night: 'night track' } as const;

/** Builds the full race call. `result` must have `replay` (engine 1.2+). */
export function callRace(result: RaceResult, ctx: CallContext): RaceCall {
  const replay = result.replay;
  if (!replay) return { events: result.events, used: [], flags: [] };
  const { frames } = result;
  const names = ctx.horses.map((h) => h.name);
  const idOf = (i: number) => ctx.horses[i].id;
  const rand = mulberry32(hashString(`call:${result.seed}`));
  const recent = new Set(ctx.recent ?? []);
  const used: string[] = [];

  const pick = (slot: string, pool: Pool = P[slot]): string => {
    const fresh = pool.map((_, i) => i).filter((i) => !recent.has(`${slot}.${i}`) && !used.includes(`${slot}.${i}`));
    const choices = fresh.length > 0 ? fresh : pool.map((_, i) => i);
    const i = choices[Math.floor(rand() * choices.length)];
    used.push(`${slot}.${i}`);
    return pool[i];
  };
  const fill = (text: string, vars: Record<string, string | number>) =>
    text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

  const out: RaceEvent[] = [];
  const facts = new Set<RaceEvent>();
  const say = (t: number, slot: string, vars: Record<string, string | number>, extra: Partial<RaceEvent> = {}) => {
    out.push({ t, text: fill(pick(slot), vars), ...extra });
  };

  const p = replay.phases;
  const finish = replay.finishTick;
  const order = (t: number) => rankOrder(frames[Math.min(t, frames.length - 1)]);

  // Gate.
  say(0, 'gate', { where: WHERE[ctx.conditions.track] }, { highlight: true });
  const breakTick = Math.min(Math.max(1, p.order - 1), 8);
  const atBreak = frames[breakTick];
  const best = argmax(atBreak);
  const worst = argmin(atBreak);
  if (atBreak[best] - atBreak[worst] > 6 && rand() < 0.5) say(breakTick, 'slow', { H: names[worst] }, { horseId: idOf(worst) });
  else say(breakTick, 'broke', { H: names[best] }, { horseId: idOf(best) });

  // The full order, once.
  const orderTick = Math.min(p.order + 6, Math.max(p.order, p.settle - 1));
  const o = order(orderTick).map((i) => names[i]);
  say(orderTick, 'order', { 1: o[0], 2: o[1], 3: o[2], 4: o[3], 5: o[4], 6: o[5] });

  // Settling.
  const settleA = p.settle + Math.round((p.move - p.settle) * 0.3);
  const settleB = p.settle + Math.round((p.move - p.settle) * 0.75);
  const lead = order(settleA)[0];
  say(settleA, 'travelling', { H: names[lead] }, { horseId: idOf(lead) });
  const atB = order(settleB);
  const track = ctx.conditions.track;
  const lover =
    track === 'dry' ? -1 : atB.slice(0, 3).find((i) => (track === 'muddy' ? ctx.horses[i].mud : ctx.horses[i][track]) === 'loves') ?? -1;
  if (lover >= 0) say(settleB, 'loves', { H: names[lover], going: GOING[track as keyof typeof GOING] }, { horseId: idOf(lover) });
  else say(settleB, 'pushed', { H: names[atB[atB.length - 1]] }, { horseId: idOf(atB[atB.length - 1]) });

  // The move: the biggest mover, and lead changes.
  const gains = ctx.horses.map((_, i) => rankOf(frames[p.move], i) - rankOf(frames[p.stretch], i));
  const mover = argmax(gains);
  if (gains[mover] >= 2) say(p.move + Math.round((p.stretch - p.move) / 2), 'herecomes', { H: names[mover] }, { horseId: idOf(mover) });
  let leader = argmax(frames[p.move]);
  let lastCall = -Infinity;
  for (let t = p.move + 1; t < finish; t++) {
    const l = argmax(frames[t]);
    if (l === leader) continue;
    const prev = leader;
    leader = l;
    if (t - lastCall < LEAD_CALL_GAP || t === p.stretch) continue;
    lastCall = t;
    if (t < p.stretch) say(t, 'takeover', { H: names[l], H2: names[prev] }, { horseId: idOf(l) });
    else say(t, 'digsin', { H: names[l] }, { horseId: idOf(l), size: 'big' });
  }

  // The stretch.
  const s = order(p.stretch);
  const gap = frames[p.stretch][s[0]] - frames[p.stretch][s[1]];
  if (gap < LENGTH_UNITS) say(p.stretch, 'locked', { H: names[s[0]], H2: names[s[1]] }, { horseId: idOf(s[0]), highlight: true, size: 'big' });
  else say(p.stretch, 'clear', { H: names[s[0]] }, { horseId: idOf(s[0]), highlight: true, size: 'big' });

  // The wire: the runner-up closing in.
  const atWire = order(p.wire);
  const gapStretch = frames[p.stretch][s[0]] - frames[p.stretch][s[1]];
  const gapWire = frames[p.wire][atWire[0]] - frames[p.wire][atWire[1]];
  if (p.wire < finish && gapWire < LENGTH_UNITS && gapStretch - gapWire >= LENGTH_UNITS / 2) {
    say(p.wire, 'closing', { H: names[atWire[0]], H2: names[atWire[1]] }, { horseId: idOf(atWire[1]), size: 'big' });
  }

  // Facts from the engine, reworded with today's (possibly claimed) names.
  const carrotSeen: number[] = [];
  for (const ev of result.events) {
    if (ev.horseId === undefined || ev.t > finish) continue;
    const i = ctx.horses.findIndex((h) => h.id === ev.horseId);
    if (i < 0) continue;
    // A bell hesitation and a bell stumble read differently; a repeat carrot says the carrots are still working.
    const slot =
      ev.kind === 'bell' ? (ev.effect === 'hesitate' ? 'hesitate' : 'bell')
      : ev.kind === 'carrot' ? ((carrotSeen[i] = (carrotSeen[i] ?? 0) + 1) > 1 ? 'carrotMore' : 'carrot')
      : 'stumble';
    const fact: RaceEvent = { ...ev, text: fill(pick(slot), { H: names[i] }), highlight: ev.highlight };
    facts.add(fact);
    out.push(fact);
  }

  // The wire: story tag + winner, one line so nothing is said after the winner.
  const flags = storyFlags(result, ctx);
  const w = ctx.horses.findIndex((h) => h.id === result.order[0]);
  const top = flags[0];
  let tag = '';
  if (top) {
    const rival = top.kind === 'rival' ? names[ctx.horses.findIndex((h) => h.id === top.rivalId)] : '';
    tag = fill(pick(`tag.${top.kind}`, TAG[top.kind]), {
      n: 'n' in top ? top.n : '',
      going: top.kind === 'specialist' ? GOING[top.track] : '',
      w: top.kind === 'rival' ? top.wins : '',
      l: top.kind === 'rival' ? top.losses : '',
      R: rival,
    });
  }
  const lengths = replay.margin.lengths;
  const winSlot = replay.photo ? 'photo' : lengths < 1 ? 'winClose' : lengths >= 3 ? 'winEasy' : 'win';
  const winLine = fill(pick(winSlot), { H: names[w], margin: replay.margin.text });
  out.push({ t: finish, text: tag ? `${winLine} ${tag}` : winLine, highlight: true, size: 'big', horseId: idOf(w) });

  // Phase on every line; one line per tick (crowd and stumble facts win over colour).
  const phaseOf = (t: number): ReplayPhase =>
    t >= p.wire ? 'wire' : t >= p.stretch ? 'stretch' : t >= p.move ? 'move' : t >= p.settle ? 'settle' : t >= p.order ? 'order' : 'gate';
  const events = dedupeTicks(out.filter((e) => e.t <= finish), facts).map((e) => ({
    ...e,
    phase: phaseOf(e.t),
    size: e.size ?? (e.t >= p.stretch ? 'big' : 'normal'),
  }));
  return { events, used: [...new Set(used)], flags };
}

/**
 * Keeps the call readable: two COLOUR lines on one tick become one (the bigger, else the later).
 * Facts (stumbles, carrot and bell moments) are never dropped.
 */
function dedupeTicks(events: RaceEvent[], facts: Set<RaceEvent>): RaceEvent[] {
  const sorted = [...events].sort((a, b) => a.t - b.t);
  const out: RaceEvent[] = [];
  for (const ev of sorted) {
    const prev = out[out.length - 1];
    if (prev && prev.t === ev.t && !facts.has(prev) && !facts.has(ev)) {
      if (ev.size === 'big' || prev.size !== 'big') out[out.length - 1] = ev;
      continue;
    }
    out.push(ev);
  }
  return out;
}

function rankOrder(frame: number[]): number[] {
  return frame.map((_, i) => i).sort((a, b) => frame[b] - frame[a] || a - b);
}

function rankOf(frame: number[], i: number): number {
  return rankOrder(frame).indexOf(i) + 1;
}

function argmax(xs: number[]): number {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (xs[i] > xs[best]) best = i;
  return best;
}

function argmin(xs: number[]): number {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (xs[i] < xs[best]) best = i;
  return best;
}
