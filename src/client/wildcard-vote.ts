import { IS_MOCK_MODE } from './api.ts';
import { GUEST_HORSES } from './sprites/guest-horses.ts';
import { renderGuestPortraitToCanvas } from './sprites/horses.ts';
import { displayHorseName } from './horse-display.ts';

// Demo choices are local only. On Reddit the API supplies the available horses.
type WildcardId = string;

type VoteState = {
  targetDay: number;
  closesAt: number;
  open: boolean;
  options: { id: WildcardId; name: string; type: string }[];
  counts: number[];
  total: number;
  myVote: WildcardId | null;
};

const modal = document.querySelector<HTMLElement>('#wildcard-vote-modal')!;
const launch = document.querySelector<HTMLButtonElement>('#btn-wildcard-vote')!;
const close = document.querySelector<HTMLButtonElement>('#btn-close-wildcard-vote')!;
const description = document.querySelector<HTMLElement>('#wildcard-vote-description')!;
const options = document.querySelector<HTMLElement>('#wildcard-vote-options')!;
const status = document.querySelector<HTMLElement>('#wildcard-vote-status')!;
let state: VoteState | null = null;
let busy = false;

function localState(choice?: WildcardId): VoteState {
  const dayText = document.querySelector('#meta-day-date')?.textContent ?? '';
  const day = Number(dayText.match(/DAY\s+(\d+)/i)?.[1] ?? 1);
  const key = `daily_derby_mock_wildcard_${day}`;
  const candidates = Array.from({ length: 3 }, (_, index) => GUEST_HORSES[((day - 1) * 3 + index) % GUEST_HORSES.length]);
  if (choice) localStorage.setItem(key, choice);
  const myVote = localStorage.getItem(key) as WildcardId | null;
  return {
    targetDay: day + 2, closesAt: Date.now() + 86400000, open: true,
    options: candidates.map(h => ({ id: h.id, name: h.name, type: `Speed ${h.speed} · Stamina ${h.stamina} · Mud ${h.mud}` })),
    counts: candidates.map(h => h.id === myVote ? 1 : 0), total: myVote ? 1 : 0, myVote,
  };
}

async function requestVote(choice?: WildcardId): Promise<VoteState> {
  if (IS_MOCK_MODE) return localState(choice);
  const response = await fetch('/api/wildcard-vote', choice ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice }),
  } : undefined);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load the vote. Please try again.');
  return data as VoteState;
}

function render() {
  options.replaceChildren();
  if (!state) return;
  description.textContent = `Choose a guest for Day ${state.targetDay}. The winner takes lane six for that race.`;
  state.options.forEach((horse, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wildcard-option';
    button.classList.toggle('selected', state!.myVote === horse.id);
    button.disabled = busy || !state!.open || !!state!.myVote;
    const info = document.createElement('span');
    const guest = GUEST_HORSES.find(candidate => candidate.id === horse.id || candidate.name === horse.name);
    if (guest) {
      const portrait = document.createElement('canvas');
      portrait.className = 'wildcard-option-portrait';
      portrait.setAttribute('aria-hidden', 'true');
      renderGuestPortraitToCanvas(portrait, guest.id, 2);
      button.append(portrait);
    }
    const name = document.createElement('strong');
    const detail = document.createElement('small');
    name.textContent = displayHorseName(horse.name);
    detail.textContent = horse.type;
    info.append(name, detail);
    const result = document.createElement('span');
    if (state!.myVote || !state!.open) {
      result.textContent = state!.total ? `${Math.round((state!.counts[index] / state!.total) * 100)}%` : '—';
    } else result.textContent = 'Vote →';
    button.append(info, result);
    button.addEventListener('click', () => { void castVote(horse.id); });
    options.append(button);
  });
  const deadline = `${new Date(state.closesAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  status.textContent = state.myVote ? `Vote recorded · ${state.total} ${state.total === 1 ? 'vote' : 'votes'}${state.open ? ` · closes ${deadline}` : ''}`
    : state.open ? `Tap a horse to vote. One vote per player · closes ${deadline}.`
    : 'Voting is closed. The normal field runs if nobody voted.';
}

async function castVote(choice: WildcardId) {
  if (busy) return;
  busy = true;
  render();
  status.textContent = 'Recording your vote…';
  try { state = await requestVote(choice); busy = false; render(); }
  catch (error) {
    busy = false;
    render();
    status.textContent = error instanceof Error ? error.message : 'Could not save your vote.';
  }
}

async function open() {
  modal.classList.remove('hidden');
  close.focus();
  options.replaceChildren();
  status.textContent = 'Loading the community vote…';
  try { state = await requestVote(); render(); }
  catch (error) { status.textContent = error instanceof Error ? error.message : 'Could not load the vote.'; }
}
function dismiss() { modal.classList.add('hidden'); launch.focus(); }
launch.addEventListener('click', () => { void open(); });
close.addEventListener('click', dismiss);
modal.addEventListener('click', event => { if (event.target === modal) dismiss(); });
modal.addEventListener('keydown', event => { if (event.key === 'Escape') dismiss(); });

// Until Ejin's API exists, keep the control out of the Reddit game rather than showing a broken vote.
const results = document.querySelector<HTMLElement>('#screen-results')!;
async function checkAvailability() {
  if (!results.classList.contains('active')) return;
  try {
    const available = await requestVote();
    if (available && Array.isArray(available.options) && available.options.length > 0) {
      launch.classList.remove('hidden');
    }
  } catch {
    launch.classList.add('hidden');
  }
}
new MutationObserver(() => { void checkAvailability(); }).observe(results, { attributes: true, attributeFilter: ['class'] });
void checkAvailability();
