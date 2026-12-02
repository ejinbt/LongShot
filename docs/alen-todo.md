# Alen: UI to do (from Dec 2)

Written 29 Nov while Alen's Gemini limit is out until **Dec 2**. Feature freeze is **Dec 3**, so this is about
one day: do it top to bottom and stop where time runs out. The backend for every item is already on `main`
(pull first). Full specs are in `docs/replay-guide.md` (U-numbers) and `docs/horse-setup.md`.

Reddit playtest: `npm run dev` must be running to upload to r/daily_derby_dev (it had stopped on 29 Nov, which
is why Reddit looked older than `npm run dev:ui`). The "Updating…" step can take ~20 minutes.

**Go-public plan (decided 30 Nov):** Dec 2 Alen finishes and `ui/new-updates` is merged into main. Dec 3
freeze: remove the "(test)" menu items and bots, restart from Day 1, `devvit publish`, make the subreddit public.
Status 30 Nov (merged to main as d13ad06, live as v0.0.1.185): 1, 2, 4, 5 done, and 6's wording + rules skip
done. **Left: 3 (Post your take), the phone spotlight test in 6, 7 (mobile check).**

## New 2 Dec (before go-public): 3 fixes from the final test
The server side of all three is on `main` (pull first).

### A. The tutorial shows again for players who already played
The guide's "done" flag is only in `localStorage`, which the Reddit app and other devices don't keep, so Ejin
sees the tutorial again. `/api/today` now has **`returning: true`** for anyone who has finished a race or
tipped today.
- `initPaddockGuide()` (game.ts ~1302): also skip when `this.todayData.returning` is true (keep the
  localStorage check too).
- Same for the "How to Play" rules page on open: skip it when `returning`.

### B. Leaderboards: say what the numbers mean
Ejin: "7r ? tells shit". Each tab gets a small column header row above the list, and the numbers get words.
The server now sends 15 rows (was 10), so the empty space under row 10 fills up.

| Tab | Column header | Right side of each row (small · big) | YOUR RANK bar |
|---|---|---|---|
| Season | Tipster · Wins · Points | `3 wins` · **`227 pts`** | `#19 · 133 pts` |
| Sharpest | Tipster · Top-3 tips · Hit rate | `3 of 7 top 3` · **`43%`** | `#1 · 43% top 3` |
| Top Runners | Horse · Record · Wins | `9 races · 5 top 3` · **`4 wins`** | (none) |

- Sharpest: `entry.top3` and `entry.races` are already in each row. Use "1 win" / "1 race" for one.
- Top Runners: each `horses` entry now has **`races`**. Don't give the rank-1 horse the `is-me` highlight
  (that style means "you").
- Sharpest note under the tabs: "How often your tip finishes in the top 3. You need 7 races to be listed."
- Empty Sharpest table: "No one has 7 races yet. Tip every day to get listed."

### C. "Tipster" instead of your name
`userHandle` comes from `season[me.rank - 1]` (game.ts ~682), so anyone outside the rows shown is called
"Tipster" (also in "Post as Tipster"). `/api/leaderboard` `me` now has **`user`** (username, no `u/`): use
`me.user` first.

### Join button: no UI change
It shows "Could not join right now" during the playtest. Reddit only lets an app act as the user (join, post as
them) once the published version is approved, and in the playtest only for the app owner's account
(u/DayEducational7569). It should work for everyone after `devvit publish` is approved. Keep the button.

## New 1 Dec: guest horses rotate in (server picks, no player vote)
Decided with Ejin: we choose the field, not the players. From the next race day, `/api/today` has **two guests**
from your 12 in two lanes every day (`src/shared/rotation.ts`), chosen for the most open race in that day's
track, distance and crowd. A guest horse has `guest: "<id>"` (your ids), your exact `name`, its stats, `coat`,
`silk` and a `type` like "Snow stayer"; `id` is still the lane (tips, carrots, shop all work as before).
Mod Studio horses are never benched unless there's no other choice; no regular sits out two days running.
1. **Top Runners:** use the new `entry.name` from `/api/leaderboard` `horses` (the regular's own name). Today the
   tab reads the name from today's card, so on a guest day it shows the guest's name with the regular's wins.
2. **Mod Studio on a guest lane:** `pendingHorses` now always lists that slot's own horse, so opening the slot
   shows the mod's horse, not the guest (the "Tomorrow" badge appears there too; fine, or say "Sitting out today").
3. Optional: a small "Guest" tag on guest cards (`horse.guest` set).
4. The **Vote** button: no vote API is coming (we pick), so it stays hidden; remove it when convenient.
   Your `rotateMockField` keeps the local preview working; the live card comes from the server.

**Status 1 Dec night (12d4097 on main):** pronouns ✓, Post your take ✓, Top Runners `entry.name` ✓, Vote
button removed ✓, build picker removed ✓, Guest tag ✓. **Left: the phone spotlight test (6) and the mobile
check (7).** Tiny: the take preview shows "Mr.Overtime" (display spacing) while the posted comment says
"Mr. Overtime"; fine to leave.

## New 1 Dec: Mod Studio is looks only (stats locked)
Decided with Ejin: mods can change a horse's name, coat, rider colour, eyes and boots, never its stats. With
the 12 guests rotating in there's enough variety, and a mod can't tilt races. The server already ignores
`build` (sending it is harmless) and no longer returns `winRates` or a balance warning.
1. Remove the **BUILD TEMPLATE** picker from Mod Studio (`#mod-studio-builds`); show the horse's type
   ("Sprinter") as plain text if you like.
2. Optional line under the name: "Looks only: stats stay the same, so races stay fair."

## New 1 Dec: no genders on horses
Decided with Ejin: horses have no gender in the game, and text uses the horse's **name** instead of he/she/it
(the server's commentary and "why" lines already do).
1. Remove the pronoun stamp on the horse card (`#hero-pronouns` in `game.html`) and the `pronouns` field in
   `sprites/horses.ts` and `sprites/guest-horses.ts`.
2. Rewrite the bios without he/she/him/his/her: use the name, or no pronoun at all ("Explodes out of the gate
   like a cannonball, then dares the field to catch Duke Thunder…"; "Carries speed well past the final bend").

## Must do (each is small, and the server already depends on it)

### 1. Stable Shop: only the tipped horse
Since e9647d8 the server refuses accessories and name claims on any horse except the one you tipped today, with
`{ error }` ("Tip a horse first…" / "You can only style or name the horse you tipped (#n)").
- Before a tip: show "Tip a horse to style it" instead of the shop.
- After a tip: open the shop on the tipped horse, other horses disabled.
- Remove any "3-day cooldown" text: now one name claim a day, on your tipped horse, 500 Hay.

### 2. Join button really subscribes (U11)
It now only opens the subreddit page. Instead:
- Tap → `POST /api/subscribe` (no body). `{ ok: true }` → "✓ Joined, see you tomorrow". `{ ok: false, error }` → toast.
- Hide the button when `/api/today` has `joined: true`, and for logged-out players.
- Reddit only allows this on a tap, never automatically.

### 3. 💬 Post your take (U13)
After the player tips, while tips are open:
- Button **💬 Post your take**; hide it when `/api/today` has `myTake: true`, before a tip, after tips close.
- Tap → sheet: preview + one optional line ("Why this horse?", max 200). Preview =
  `takeText({ horseName, action: { kind, horseName }, note })` from `src/shared/take.ts` (the server uses the
  same function, so the preview matches the posted comment).
- Post → `POST /api/take` with `{ note }` → `{ status: 'posted' }`: toast "Your take is in the thread 💬";
  `{ error }`: show it.
- Posted as the player under the app's pinned "pre-race takes" comment: only when they tap Post.

### 4. Mod Studio after Save
- On `ok: true`: close the popup, show the server's `message` ("Saved … Starts from the next race day.").
- `appliedImmediately` is always `false` on Reddit: nothing changes on today's card.
- "🕒 Tomorrow" badge on slots listed in `/api/today` `pendingHorses` (mods only); opening such a slot loads
  the draft from `pendingHorses`, so the mod sees what they saved.
- Wrap `saveModHorseSetup` in try/catch: on error, keep the popup open and show `error` under the name field.

## Should do

### 5. 🎯 Sharpest tipsters tab (U12)
`/api/leaderboard` has `sharpest` (top 10 by top-3 rate, 7+ races: `user`, `hitRate`, `top3`, `races`,
`perRace`) and `me.hitRate`, `me.top3`, `me.races`, `me.sharpRank`.
- Leaderboard tabs: **🏆 Season** (as now) and **🎯 Sharpest** ("71% top 3 · 12 races"), with
  "Ranked by how often your tip finishes top 3. Needs 7 races."
- Results card: "🎯 Top 3 in 9 of your 12 races (75%)"; under 7 races: "3 more races to join the Sharpest table".

### 6. Onboarding touch-ups
- Step 4 says "Tap **Back** below to print your daily ticket": should name the lock-in button ("Back" sounds
  like leaving).
- If the "How to Play" rules page still opens before the paddock on a first visit, skip it then (keep the
  "Rules?" link). The spotlight already teaches it; judges warn against wall-of-text instructions.
- Test on Reddit on a phone (private window + an account that hasn't tipped): the spotlight lines up with the
  horse cards, stats and carrot/bell buttons, and never shows again after a tip.

### 7. Mobile check
iPhone and Android, inside the Reddit app: paddock, race, results, shop, leaderboard at 320 px.

## Already done on the backend, nothing needed from the UI
- Near-miss lines: `whyMine` now says "placed 2nd, a nose behind Starlight Prism" / "It was 4th at the final
  stretch". Same field you already show.
- Results comment marks photo finishes and lists who "Called it".

## Horse numbers on the track: answered
Off on purpose (`showNumber: false`, 54bad56): the positions already show at the top of the race. Nothing to do.

## After the freeze (not for Dec 2)
- `docs/gameplay.md` point 6: simpler first visit (decide later).
- Point 7: daily matchup (shelved until after the hackathon).
