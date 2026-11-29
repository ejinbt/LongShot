# Replay & daily-loop upgrade — building guide (UI)

For: Alen (UI) and the AI agent working with him. Backend: Ejin + Claude.
Source: the research report `reports/Horse race watching excitement.md` (why each item exists).

**Read this first, agent:** every file, field and function named here exists in this repo or is defined
in section 2 below. If something you need is not listed, ask; do not invent endpoints or fields.
The server decides the race. The client only presents it.

---

## 0. Rules that apply to every item

1. **Never change the result.** The race is decided on the server (`src/shared/engine.ts`, seeded).
   The client may change speed, zoom, captions and layout. Never positions, order, or margins.
2. **Effects follow race facts, never the player's tip.** A photo-finish freeze happens when the real
   winning margin is small, whoever the player tipped. No "so close!" / "try again" text about the
   player's own horse. (Near-miss effects aimed at the player's pick are a known harmful pattern.)
3. **Inline rules still hold.** The post is 512 px tall inside the feed: tap/click only, no inner
   scrolling, no wheel/touch capture, no `touch-action: none`. Bigger panels open full screen.
4. **Every new field is optional.** Old races and the current server don't have them yet. If a field is
   missing, fall back to today's behaviour. Nothing may crash or go blank.
5. **Skip and Watch again keep working** exactly as now (`markWatchedAndShowResults('replay' | 'skip')`).

---

## 1. What already exists (don't rebuild)

- `RaceResult.frames: number[][]`: one entry per tick, each a list of 6 positions (0 → 1000 = finish),
  in the same order as `card.horses`. Races finish in about 250–350 ticks.
- `RaceResult.events: RaceEvent[]`: commentary lines with tick `t`; `kind: 'carrot' | 'bell'` for crowd
  moments; `horseId` on every stumble and crowd moment.
- Engine 1.3+: every 🥕/🔔 event also has `effect`:
  - `'boost'`: the carrots are keeping that horse faster. The first one fires once they have saved ¼ length,
    then one more per further length, at most 3 per horse.
  - `'hesitate'`: a bell made it slow down for 4 ticks (to 80% speed, about a quarter length lost).
  - `'stumble'`: a bell caused a big stumble (12 ticks at 35%). Rare.
  No `effect` (older races) on a bell = stumble. Each one is a REAL speed change, so show the small pop-up on
  that horse at tick `t` for every one: this is how players see the crowd working. Expect pop-ups in about
  2 of 3 races with players, about 1–3 per race.
- The replay loop is in `src/client/game.ts` (the `this.raceTimer = window.setInterval(…, 33)` block,
  about line 1720). It plays 1 tick every 33 ms, so a race lasts about 10 s today.
- Photo-flash freeze (`isFreezeHold`, about line 1836), crowd pop-ups (`this.crowdPopups`), the HUD phase
  text (`FURLONG x OF 6`), stumbles (`this.stumbleUntil`).
- Claimed horse names: `applyStableNamesToCard()` already renames `todayData.horses[i].name`.

---

## 2. Data contract (backend adds these; types go in `src/shared/types.ts`)

Claude adds these types and fills them on the server. Until a field ships, it is absent and you fall
back (rule 4). Mock fixtures with every field filled will be in `mock/fixtures/` (section 4).

```ts
// RaceEvent: new optional fields
phase?: 'gate' | 'order' | 'settle' | 'move' | 'stretch' | 'wire';
size?: 'normal' | 'big';            // 'big' = stretch/wire calls and the winner line

// RaceResult: new optional fields
replay?: {
  finishTick: number;               // index in frames where the winner crosses 1000
  phases: { gate: number; order: number; settle: number; move: number; stretch: number; wire: number }; // first tick of each
  lastLeadChangeTick?: number;
  photo: boolean;                   // true when the winning margin is under a head → PHOTO freeze
  margin: {
    kind: 'nose' | 'short-head' | 'head' | 'neck' | 'half' | 'three-quarters' | 'length' | 'lengths' | 'distance';
    lengths: number;                // e.g. 0.05, 0.25, 2.5
    text: string;                   // ready to show: "a nose", "a short head", "2½ lengths"
  };
  moments: {                        // the crowd cut-ins: at most 2, already chosen by the server
    t: number; horseId: number; kind: 'carrot' | 'bell';
    count: number;                  // how many players fed / rang it
    gained: number;                 // places that moment changed (for captions, optional)
  }[];
  pace: { from: number; to: number; rate: number }[];  // playback speed per tick range, covers 0..frames.length
};
why?: string[];                     // 2–3 plain lines: "Why it happened"
whyMine?: string;                   // one plain line about the caller's tip (only from /api/result for that player)

// RaceCard: new optional fields
headlines?: string[];               // 0–2 storylines: "Bramble goes for 4 in a row"
// Horse (inside card.horses): new optional field
mood?: string;                      // Paddock Report line: "Bright-eyed and eager on a dry mile"
```

Commentary text, story tag lines, the 3-day no-repeat rule and claimed names inside commentary are all
done on the server. You render `events` as they come.

---

## 3. UI items (in build order)

### U1. Running-order strip + "YOUR TIP" marker
**What:** a strip of 6 silk chips across the top of the race frame, sorted by current position, leader on the left.
- Each tick: order = horse indices sorted by `frames[tick][i]` descending (ties: lower index first).
- When two chips swap, animate the swap over about 150 ms so an overtake reads as an event.
- The tipped horse (`lockedTip.horseId`) gets a high-contrast outline and a `YOUR TIP` tag, on the chip and on
  its sprite, **always visible**, even in last place. Logged out or no tip: no marker.
- Chip = silk colour (`horse.silk`) + number. Check that no two chips are hard to tell apart at 320 px
  (watch red/orange and green/lime).
- Put the sort in a pure function, e.g. `src/client/replay/order.ts` → `runningOrder(positions: number[]): number[]`.

**Done when:**
- [ ] The strip always matches the sprites' order on screen (pause at 5 random ticks and compare).
- [ ] At the finish, the strip equals `result.order`.
- [ ] The tipped horse is findable in under 1 second at every moment (ask someone who hasn't seen it).
- [ ] Fits at 320 × 512 without covering the pack.

### U2. Commentary by phase
**What:** show `events` exactly as now, styled by `phase` and `size`.
- `size: 'big'` → larger, bolder line (stretch, wire, winner). Text tempo stands in for a rising voice.
- Replace the HUD `FURLONG x OF 6 · y%` with the phase name when `replay.phases` exists:
  `AT THE GATE`, `EARLY`, `SETTLING`, `THE MOVE`, `FINAL STRETCH`, `AT THE WIRE`.
- Keep stumble/crowd handling as now (`horseId` first; the text-parsing fallback can be removed once the server sends `horseId` everywhere, which it already does).

**Done when:**
- [ ] With a fixture that has phases, the HUD shows all 6 phase names in order, never backwards.
- [ ] Big lines are readable at 320 px and never wrap past 2 lines.
- [ ] A result without `phase` fields looks exactly like today.

### U3. Director: pace, slow-motion finish, PHOTO, margin words
**What:** play `replay.pace` instead of a fixed 1 tick / 33 ms.
- Keep one 33 ms timer, but each step advance the replay clock by the current segment's `rate` ticks.
  The clock is **fractional** (e.g. 41.37). Rates are below 1 for most of the race (a race is ~300 ticks
  played over 18–33 s), so you must **blend positions between frames**:
  `pos = frames[floor][i] + (frames[ceil][i] - frames[floor][i]) * fraction`. Without this, slow motion stutters.
- Fire `events` (and `moments`) when the clock first reaches or passes their tick `t`, exactly once.
- Make it a pure function you can test: `src/client/replay/pace.ts` →
  `tickAt(step: number, pace, totalTicks): number` (step = timer steps since start, returns the fractional clock,
  capped at `totalTicks - 1`). Same formula on the server: `replaySeconds()` in `src/shared/replay.ts`.
- When `replay.photo` is true: at `finishTick`, freeze about 1.2 s on the finish line with a `PHOTO` banner,
  then reveal. This replaces the current 450 ms flash freeze **only** when `photo` is true.
- Results screen: show `replay.margin.text` ("won by a short head") instead of `result.margin` when present.

**Done when:**
- [ ] `tickAt` unit tests pass (section 5): monotonic, never skips the finish tick, ends exactly at the last frame.
- [ ] Photo fixture: PHOTO banner shows, about 1.2 s, then the result. Runaway fixture: no PHOTO.
- [ ] The replay length matches the fixture's expected seconds (in its `_expect` block) within ±1 s.
- [ ] Skip during slow motion jumps straight to results.

### U4. Crowd cut-in (the carrot / bell moment)
**What:** for each item in `replay.moments` (max 2), at tick `t`:
- hold the frame 0.4 s, zoom 1.5× on that horse, burst particles,
- caption: carrot → `🥕 ×{count} — the crowd's carrots kick in for {name}!`;
  bell → `🔔 ×{count} — {name} is rattled!` (a hop and a "!" bubble; never a fall, keep it comic).
- Every other `kind` event still gets the small pop-up (🥕 or 🔔 over the horse, about 1 s). Only `moments` get the big cut-in.
- `hesitate`: a small flinch (no hop); `stumble`: the hop + "!" bubble. Never a fall.
- `{name}` = `todayData.horses` name (already includes claimed names).

**Done when:**
- [ ] Carrot fixture: one cut-in at the right horse and tick; caption count matches `count`.
- [ ] Never more than 2 cut-ins in a race, even if `events` has more crowd lines.
- [ ] After the hold, the race resumes at the same tick (no jump, no lost ticks).
- [ ] Inline: the zoom stays inside the 512 px frame.

### U5. Distance posts
**What:** posts scroll past on the track at **3f, 2f, 1f** (furlongs) to go.
- A race is `RACE_LENGTH = 1000` units. Furlongs by distance: sprint 6, mile 8, marathon 16.
  Post k furlongs out sits at position `1000 - k * (1000 / furlongs)`.
- Small ticks at the phase starts if `replay.phases` exists.

**Done when:**
- [ ] On a mile, the 1f post passes when the leader is at 875 (check by pausing).
- [ ] Posts never cover a horse's number.

### U6. Results: "Why it happened" card
**What:** under the result, a card with `why` (2–3 lines) and then `whyMine` as a plain line.
- Plain framing only: "Your tip, Bramble: placed 3rd, +10". No retry nudges.
- Inline: must fit the 512 px Results screen without scrolling; if it doesn't fit, show the first line and a
  `Why?` button that opens the full card full screen (`requestExpandedMode(event, 'game')`).

**Done when:**
- [ ] With the fixture, all lines show; without `why`, nothing changes.
- [ ] No scrolling inside the post on the Results screen (wheel + swipe test).

### U7. Paddock: headlines + mood lines
**What:**
- `card.headlines` (0–2) as a small "Today's story" ticker/plaque in the Paddock.
- `horse.mood` as one italic line in each horse's detail (where traits/form show now).

**Done when:**
- [ ] Shows on Paddock at 320 × 512 without scrolling; absent fields hide the element.
- [ ] Logged-out view shows them too.

### U8. Replay length
Nothing extra to build: U3's `pace` sets the length. The server aims for about **30 s for a runaway and up
to 40 s for a close finish** (short sprints come out a bit shorter, about 25 s) (tunable on our side). If you think a different length feels better, tell us
the number; don't hard-code it in the client.

### U9. Slow motion ONLY for close finishes
**What:** no slow motion anywhere else in the race. The race plays at one steady pace with the legs at full
gallop: it should look like a normal race, just on a longer course (keep about 25–35 s; scroll the track
faster or make it longer instead of slowing the horses).
Real slow motion happens only when `replay.closeFinish` is set (winning margin under half a length, about
1 race in 7; every PHOTO is one):
- from tick `closeFinish.from` to `closeFinish.to` (the winner crossing): slow motion, legs slowed too,
- zoom in on the legs of the two horses in `closeFinish.horseIds` (winner first) at the line,
- then the PHOTO freeze if `replay.photo`, else straight to the result.
Crowd cut-ins (`replay.moments`) keep their short hold and zoom, at normal leg speed.
- [ ] `photo.json` / `myplace2.json`: slow motion + leg zoom on the two horses at the end, nowhere else.
- [ ] `runaway.json`, `empty.json`: no slow motion at all.
- [ ] It triggers on the real margin only, never because of the player's tip.
- [ ] 🥕/🔔: small icon popping over the horse (as before), not a toast.

Engine 1.4 (28 Nov): closer races, so `closeFinish` is now set in about **1 race in 5** (was 1 in 7).

### U10. Moderator horses: names, coat, rider colour, build come from the card
Moderators can set up the six horses (name, coat, rider colour, build). Nothing about a horse may be
hardcoded by id any more. **Full spec, fields and checklist: [horse-setup.md](horse-setup.md)** ("UI tasks").

---

### U11. "Join for tomorrow's race" on the results card (judging point 5: re-engagement)

- One button on the results card: **"🔔 Join r/{subreddit} for tomorrow's race"**. Hide it when `/api/today`
  has `joined: true`, and for logged-out players.
- Tap → `POST /api/subscribe` (no body). Reply `{ ok: true, subreddit }` → swap the button for "✓ Joined, see you
  tomorrow" next to the forecast. `{ ok: false, error }` → small toast, keep the button.
- Reddit allows subscribing only on a tap: never call it automatically.
- Done when: the button shows once per player, joins show in "Daily Derby usage stats" (`joined`).

### U12. "Sharpest tipsters" tab on the leaderboard + your hit rate

`/api/leaderboard` now also has:
- `sharpest`: top 10 by **top-3 rate** (how often their tip finished top 3), players with at least
  `sharpMinRaces` (7) races. Each row: `user`, `hitRate` (whole %), `top3`, `races`, `perRace`.
- `me.races`, `me.top3`, `me.hitRate`, `me.perRace`, and `me.sharpRank` (absent until 7 races).

UI:
- Leaderboard: two tabs, **🏆 Season** (total points, as now) and **🎯 Sharpest** ("71% top 3 · 12 races").
  Under Sharpest, one line: "Ranked by how often your tip finishes top 3. Needs 7 races."
- Results card / profile: "🎯 Top 3 in 9 of your 12 races (75%)". Before 7 races: "3 more races to join
  the Sharpest table".
- Done when: both tabs readable at 320 px; a player with under 7 races sees the countdown line, not a rank.

### U13. "Post your take" before the race (comments in the thread, judging point 5)

After the player tips, while tips are open, show **💬 Post your take**. Hide it when `/api/today` has
`myTake: true`, before a tip, and once tips close.

- Tap → a small sheet: the preview of the comment + one optional text line ("Why this horse?", max 200
  characters). Build the preview with `takeText()` from `src/shared/take.ts` (same function the server uses):
  `takeText({ horseName, action: { kind, horseName }, note })` gives
  "🏇 My tip: **Sir Biscuit** 🥕 carrot for Sir Biscuit" + the note as a quote.
- **Post** → `POST /api/take` with `{ note }`. Reply `{ status: 'posted', commentId }` → toast "Your take is
  in the thread 💬" and hide the button. `{ error }` → show it (too long, link, already posted, closed).
- It is posted AS THE PLAYER, as a reply to the app's pinned "🏇 Race Day N: pre-race takes" comment. Never
  post without the player tapping Post (Reddit rules).
- After the race the results comment lists "🎯 Called it" (players whose take backed the winner, spoiler
  tagged), and the first 10 get a spoiler-tagged reply under their take (Reddit notifies them).
- Done when: one take per player per race, the preview matches the posted comment, works at 320 px.

## 4. Test fixtures (how you test without waiting for real races)

`npm run fixtures` (in `src/tools/fixtures.ts`) runs the **real engine** on chosen seeds and writes
`mock/fixtures/*.json`. They are committed: just pull. Each file is:

```ts
{
  _about: string;                 // the scenario
  _expect: { winner: number; photo: boolean; margin: string; seconds: number; moments: number;
             myPlace: number | null; notes: string[] };   // what the UI must do
  card: RaceCard;                 // status 'finished', watched false, myTip set (except 'empty')
  crowd: CrowdView;
  result: RaceResult;             // includes `replay` (except 'old'); myPlace set when there is a tip
  stable?: { horses: Record<number, HorseCustomization> };  // only 'named'
}
```

Shipped so far: `replay` (phase 1) and `phase`/`size` on every event with the new race call (phase 2).
Fields from later backend phases (`why`, `whyMine`, `headlines`, `mood`) appear
in the fixtures as each phase ships; regenerate with `npm run fixtures` after pulling.

Note: in plain mock mode (`npm run dev:ui` without `?fixture=`) the client already runs the real engine
(`fetchResult` in `api.ts`), so `result.replay` is there too.

Load one in the local preview:

```
npm run dev:ui
http://localhost:5173/game.html?fixture=photo
```

(You add the `?fixture=` read in `api.ts` mock mode, next to the existing `?mode=` and `?track=` params.)

| Fixture | What it exercises |
|---|---|
| `photo` | winning margin under a head → PHOTO freeze, slow-mo to 0.25 |
| `runaway` | winner clear by 5+ lengths → no PHOTO, short replay |
| `carrot` | a carrot moment that changes the winner → U4 cut-in, "why" with a counterfactual line |
| `bell` | a bell moment on the leader → comic startle, never a fall |
| `latechange` | lead changes inside the final 15% |
| `named` | a horse with a claimed username name + an accessory (names flow into commentary) |
| `empty` | no players, no crowd moments → nothing crowd-related shows |
| `old` | a result with **none** of the new fields → must look exactly like today |
| `myplace2` | the player's tip finished 2nd by a nose → PHOTO shows (race fact) but no "so close" text |

---

## 5. Testing — the hard part

### 5.1 Automated (run `npm test`, must pass before every push)
Put pure logic in small files and test them with `node:test` (files named `*.test.ts`, picked up by
`npm run test:unit`). Minimum tests:

- `runningOrder`: sorted descending; ties stable; at the last frame equals the finish order of the fixture.
- `tickAt(step, pace, total)`:
  - never decreases as `step` grows,
  - reaches exactly `total - 1` and stays there,
  - with all rates 1 equals today's behaviour (`step`),
  - total wall time (steps × 33 ms) matches `_expect.seconds` ± 1 s for every fixture.
- Distance posts: the 1f post position for sprint/mile/marathon.
- Fixture smoke test: for every file in `mock/fixtures/`, the `_expect` block is consistent
  (e.g. `photo === true` ⇔ fixture name is `photo`/`myplace2`).

### 5.2 Manual, local (`npm run dev:ui`, every fixture)
For each fixture, at **320 × 512** and **390 × 512** (Chrome devtools device size):
- [ ] Watch it fully once, then Skip once, then Watch again once.
- [ ] Pause-check (devtools breakpoint or a temporary `?pause=tick` param) the strip vs the sprites at 3 ticks.
- [ ] Nothing covers the pack for more than about 1 s.
- [ ] Sound only after the first tap; mute works.

### 5.3 On Reddit (playtest)
Use the mod tools on a race you don't need: **Add 20 test bots ×2 → Close tips in 5 minutes** (the
scheduled job runs it by itself). Then:
- [ ] Desktop: wheel-scroll over every part of the post during the replay and the results: the feed moves.
- [ ] Phone (iOS + Android Reddit app): swipe over the post: the feed moves; replay is smooth (no stutter in slow-mo).
- [ ] Full screen button works from the Results "Why?" card.
- [ ] A second account sees the same race, same cut-ins, same PHOTO (the race is the same for everyone).
- [ ] Logged out: replay and results show; nothing personal (`whyMine`, YOUR TIP) appears.

### 5.4 Report back
For anything that fails, send: fixture or day number, device + size, a screenshot, and the console error if any.

---

## 6. Who does what

| Piece | Owner |
|---|---|
| Types in `src/shared/types.ts`, `replay` (pace, phases, photo, margin, moments), phased commentary with story tags and no-repeat, claimed names in commentary and results comment, `why` / `whyMine` (counterfactual re-run), `headlines`, `mood`, `npm run fixtures` + `mock/fixtures/` | Backend (Claude/Ejin) |
| U1–U7, `?fixture=` loading in `api.ts`, `src/client/replay/*.ts` + tests | UI (Alen) |

Start U1, U5 now (they need no new data). Start U2–U4, U6–U7 once the fixtures land; build against the
fixtures, not against live Reddit.
