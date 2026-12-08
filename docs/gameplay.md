# Gameplay: what we learned from playing, and what to improve

Ejin's notes from playtesting, plus the numbers behind them. **We decide and test these at the end**
(before the Dec 3 feature freeze). Add new points at the bottom of "Open points".

Every change to race outcomes needs `npm run sim` before and after: favourite wins about 40%, all-bell
favourite still wins about 32/25/23% (5/20/50 players), all-carrot underdog wins about 8/22/31%.

## Open points

### 1. No close finishes: the winner is always far ahead (27 Nov), changed 28 Nov

**Changed (engine 1.4.0, 28 Nov):** "compress 0.5" shipped together with point 3: differences between horses
count half per tick, but the going (loves/hates today's track) counts in full; hesitations 88% speed, bell
stumbles half chance, carrots 4.5 and bells 0.011 so the crowd keeps its power. 2,000 races, no crowd:

| | before (1.3) | now (1.4) |
|---|---|---|
| under ½ length (slow-mo finish) | 14% | 22% |
| under 1 length | 27% | 40% |
| under 2 lengths | 49% | 70% |
| 5+ lengths | 11% | 1% |
| photo finish | 4% | 7% |
| favourite wins | 39% | 46% |
| all-20 carrots carry the weakest horse | 22% | 24% |
| all-20 bells, favourite still wins | 25% | 28% |
| 🥕/🔔 moment in a 20-player race | 74% | 97% |

**Test:** run several races; about 1 in 5 should end in slow motion. Runaways are now rare.
**Seen in play:** in every test race the winner was well clear of the rest. No race came down to the line.

**It's the engine, not bad luck.** 3,000 races with no crowd (engine 1.3.0):

| Winning margin | Share of races |
|---|---|
| under ½ length | 14% |
| under 1 length | 27% |
| under 2 lengths | 49% (median is 2 lengths) |
| 5+ lengths | 11% |
| photo finish (under a short head) | about 3.5% |

So about 3 in 4 races are won by more than a length, and the lead rarely changes late (17.5% of races).

**Likely causes (to check):**
- Each horse's "good day / bad day" (`dayForm`, ±0.45 speed) is fixed for the whole race, so the gap
  grows every tick from the start. Nothing pulls the field back together.
- Tiring after `FATIGUE.start` spreads the field further: the fit horses pull away in the stretch.

**Ideas to try (one at a time, sim after each):**
- Smaller fixed `dayForm`, more of the luck as slow-changing drift during the race (a horse can have a
  good spell and a bad spell), so leads can come and go.
- Slight "pack" effect: horses far behind run a touch faster early, leaders a touch slower, fading out
  by the stretch. Keeps them together until the finish, where the real differences decide it.
- A late burst ("kick") for some horses in the final 20%, set by the seed, so the leader can be caught.
- Goal to aim for: about 40-50% of races under 1 length, more late lead changes, same favourite and crowd
  rates as now. Variety matters too: some runaways should stay.

**Experiments (27 Nov, on a copy of the engine, 600-1,000 races each; the live engine is unchanged):**

| Variant | under ½ len | under 1 len | median | photo | 5+ len | favourite wins | 🥕 underdog | 🔔 favourite | horse range |
|---|---|---|---|---|---|---|---|---|---|
| today | 13% | 27% | 2.0 | 4% | 11% | 38% | 22% | 25% | 10-25% |
| half the luck | 19% | 35% | 1.5 | 6% | 3% | **54%** | 24% | 33% | 8-26% |
| luck drifts during the race | 18% | 33% | 1.6 | 5% | 4% | **55%** | 24% | 31% | 9-25% |
| strong pack effect to 85% | 20% | 40% | 1.3 | 5% | 3% | 50% | 24% | 38% | 8-33% |
| late kick | 13% | 25% | 2.1 | 4% | 14% | 39% | 20% | 24% | 10-24% |
| longer marathon (800/1000/1400) | 14% | 25% | 2.0 | 5% | 10% | 38% | 22% | 26% | 10-24% |
| **compress 0.5 + milder hesitation** | **24%** | **47%** | **1.1** | **7%** | 1% | **38%** | **21%** | **25%** | **10-23%** |

(🥕 underdog = all 20 players carrot the weakest horse, it wins. 🔔 favourite = all 20 bell the favourite, it
still wins. Late lead changes stayed about 25% in every variant.)

What we learned:
- Luck is not the cause. Less luck gives closer finishes but the favourite wins over half the races: too
  predictable. The gaps come from the stats: a speed-5 horse gains about 10 lengths on a speed-2 horse over
  a race.
- **Best: "compress".** Every difference between horses (stats, luck, going, tiring, carrots) counts half as
  much per tick, while the random noise stays. Who wins is just as likely as today, but the gaps are halved:
  about half the races finish within a length, photo finishes almost double. With compression the bell's
  fixed slowdowns hit twice as hard, so hesitations go from 80% to 88% speed and bell stumbles to half
  chance. Then every balance number matches today, and pop-ups per race stay the same (about 5.5).
- Downside: runaways (5+ lengths) drop from 11% to 1%. Compress 0.6 keeps a few more (2%, 41% under a
  length). A rare "flyer" day could bring back the odd runaway.
- If we ship it: engine 1.4.0, the carrot pop thresholds must count the compressed (real) ground saved, and
  the replay pace/photo numbers should be re-checked (more photos = more slow motion).

**Never:** make races close on purpose for the player's own horse (see the research report: near-miss
design is the harmful pattern). Closeness must come from the race itself, for everyone.

### 2. Bells were too rare to see (27 Nov), changed
**Seen in play:** carrots popped up and the horse overtook others ("a great hook"), but no bell popped up.

**Cause:** with 21 players a horse usually gets about 3 bells, which gave only about a 45% chance of even
one hesitation.

**Changed (engine 1.3.0, tested on Reddit 27 Nov: 🔔 seen):** hesitations are now smaller and more frequent
(4 ticks at 80% speed, about ¼ length each). 3 bells out of 21 players now show a 🔔 in 87% of races,
1 bell in 45%. Bell power is the same as before (belled horse wins 20/19/17/15% with 1/3/5/10 bells,
was 21/19/18/16%). **Test:** bell the favourite, add bots, run the race, look for the 🔔.

### 3. Starlight Prism wins a lot (27 Nov)
**Seen in play:** bells popped on Starlight and she still won. Fun ("so goated"), but check she isn't too strong.

**Numbers** (3,000 races, no crowd): Starlight Prism 24%, Duke Thunder 20%, King Midnight 18%,
Lady Zoom 16%, Bella Rose 11%, Sir Biscuit 10%. An even field would be about 17% each.

**Day 6 (28 Nov):** Bella Rose was the crowd's favourite on a dry marathon, Starlight won again. Ejin: the
horses' character should decide most of the outcome. The real reason: Starlight (4/4) was good everywhere and the
going barely mattered, so the horse that suits the day didn't stand out.

**Changed (engine 1.4.0, 28 Nov):** the going now counts in full while stat gaps are compressed (point 1), mud
lovers +0.21. Stats unchanged. Every horse now has its days, and each day has a clear specialist:
- overall wins: Duke 18%, Bella 17%, Sir Biscuit 16%, Lady Zoom 16%, King Midnight 16%, Starlight 17% (Starlight was 25%).
- a horse that loves today's going wins about 79% of those days (was 56%); the winner was a top-3 pick 90% of the time.
- examples (win chance): dry sprint Duke ~55%; muddy sprint Sir Biscuit ~50-60%; muddy marathon Bella ~55%;
  night marathon King ~60%; dry marathon King and Starlight ~40% each, Bella only ~5% (she needs mud or snow).
So on Day 6 (dry marathon) Bella was a poor pick: the card's mood line and conditions now point at the right horses.

### 4. Closers run out of track (27 Nov)
**Seen in play:** King Midnight was catching Starlight Prism on carrots at the end of a marathon. "If the
race was longer, he would have taken it."

**Why:** sprint, mile and marathon are all the same length (1,000 units). Only the point where horses start
to tire moves (80% / 55% / 35%). So a "marathon" isn't longer, and a late closer can run out of track.

**Ideas to try:** make the distances really different (for example sprint 800, mile 1,000, marathon 1,400
units), with the replay pace still aiming at 30–40 s, so stamina horses and carrot comebacks get time to
arrive. Check with `npm run sim` (favourite rate, carrot underdog rate) and the margin table in point 1.

For reference, real races: a sprint (5–6 furlongs) takes about 1 minute, a mile about 1 min 35 s, the
Derby (1½ miles) about 2 min 35 s, the Grand National (about 4 miles, jumps) about 9 minutes.

### 5. Moderator horse editor: the subreddit names its own horses (27 Nov), idea
**Why:** fans care about a race when they feel connected to a side (your national team, not two random
clubs). A claimed username only gives one player that link. If the moderators name the six horses after
the subreddit's own things (a movie sub names them after actors, a Marvel sub after characters, any sub
after its running memes), the whole community gets it, and every subreddit gets its own version.
The underdog story writes itself: "Doctor Doom" against a powerless "Elena", the crowd carrots Elena home.
Mods only, so no trolls.

**Proposal (Claude):**
- Names only. Each horse keeps its stats, so balance doesn't change. The mod chooses which slot gets
  which name (Doom on the speed-5 horse, Elena on the weakest).
- The card shows each horse's type ("the speedster", "the stayer", "mud lover") so the strong one and the
  underdog are obvious.
- Applies from the next race day (today's card is frozen); form and history stay with the slot.
- Post ⋯ menu, moderators only: about 20 characters per name, Reddit's word filter, "reset to default names".

**Players suggest, moderators approve (Ejin's follow-up, Claude agrees):** drop the instant username claim
(500 Hay, own username, one day). Instead:
1. A player taps "Suggest a name" on a horse (their hero, a meme) and pays Hay.
2. It goes to a mod queue (post ⋯ menu "Review horse names"): name, horse, who suggested it. Approve / Reject.
3. Rejected: Hay refunded. Not reviewed in 3 days: refunded automatically (quiet subs).
4. Approved: runs from the next race day for a set time (a week?), credited "named by u/…", then back to the
   mod's name or the next approved one.
5. Mods can still set names directly.
Pre-approval keeps user text off a horse the whole sub sees until a mod has looked at it.
Accessories stay as they are. Our own demo uses made-up names, not real people or Marvel characters.
**Still to decide:** Hay price, how long an approved name lasts, one pending suggestion per player.

**Decided 29 Nov (Ejin):** keep the instant claim for the hackathon, no suggest-and-approve queue.
- **Styling and name claim: only the horse you tipped today.** You back your own pick; nobody styles or
  renames a rival to mock it. The server refuses any other horse ("Tip a horse first" / "only the horse you
  tipped (#n)").
- **Name claim: no 3-day cooldown.** One claim a day, 500 Hay. The price is the limit.
- **Hay economy: unchanged** (+20 a tip, +30 to 110 top 3, accessories 80 to 260, name 500). After the freeze,
  check Hay in the usage stats and tune only if accessories are everywhere or nobody can afford one.
- Moderator names (horse setup) are the everyday names; a claimed username wins for its one day.

**Editing stats (Ejin asked, 27 Nov).** Options:
- A. *(Claude's pick for the hackathon)* No stat editing: the mod chooses which existing build each name
  gets (Doom = the speed-5 sprinter, Elena = the weakest). Simple, balance unchanged.
- B. Points budget, after A if time allows: 7 points per horse split between speed and stamina (1–5 each),
  one loved and one hated track, calm or nervous. Field rules: no two identical builds, at least one sprinter
  and one stayer, changes from the next day, at most one change a week. Before saving, the server simulates
  500 races and refuses the field if any horse would win more than about 35% or under about 5%.
- Not free sliders: a mod could build one unbeatable meme horse, which kills the game and feels rigged.

**Ejin's counterpoint: let them experiment.** What if a mod gives every horse max stats, or tries other
setups? Reddit is huge, with lots of people: each subreddit can find its own "meta" (which builds work,
which fields make the best races). Free editing could be a feature, not a risk.
Notes to check when we decide:
- Stats are relative: an all-5/5 field is just an even field (everyone barely tires), which may give MORE
  close finishes, not fewer. Worth simulating (`npm run sim` with custom fields).
- The real risk is one horse far above the rest. A light guard (warn the mod, or show the simulated win
  rates next to the form before saving) may be enough, instead of refusing.
- Players should see the stats on the card, so a lopsided field is visible and the crowd can carrot
  against it.
**Work:** small backend (form, stored names, used in card, race call, why lines, comments); moderate UI
(Alen: use the card's names everywhere, no hardcoded names, show the type label).

### 6. Feels too complex for a feed game (29 Nov), idea

Ejin: the top Reddit games are dead simple (one tap, Play Store style); ours shows a lot at once.
The core is already one tap ("pick today's winner"), the depth is on top. Proposal: keep the game, simplify
the **first visit**:
1. Open on the six horses, one line: "Who wins today's race? Tap to tip." No rules page (rules behind "Rules?").
2. After the tip: "Locked in! Race at midnight." plus one optional 🥕 / 🔔 prompt.
3. Next day: replay (skippable), points + streak + Join button.
4. Hay, Stable Shop and stats appear only after the first race.
Backend: `/api/today` returns how many races the player has tipped, so the UI picks the simple or full view.
Matches judging points 1 (onboarding) and 4 (focus). **Decide later.**

### 7. Daily matchup (29 Nov), shelved until after the hackathon

A second optional tap: "🆚 Duke Thunder vs Bella Rose: who finishes ahead?" The server picks the two horses
closest to 50/50 under today's conditions (engine win chances), a few points for a right call, the replay
highlights their duel, the results comment says "Bella beat Duke by a neck, 58% called it". Gives every
player a second race to watch when their winner pick is out of it. Ejin likes it; shelved (freeze Dec 3).
Near-miss lines (point 1 follow-up) are done: `whyMine` gives the true margin and the run.

### 8. Do the best players end up on top? (29 Nov), measured

Season sim: 50 players (30 crowd bots of 6 styles, 5 random, 5 favourite-backers, 10 "pros" who weigh true
chance against expected popularity), 30- and 90-day seasons, engine 1.4, current scoring.

| Player | Points per day | Finishes #1 | Top 3 |
|---|---|---|---|
| Reads the going (track/distance/crowd fit) | 31.4 | 4-5% | 12-14% |
| Value (strong horse the crowd ignores) | 30.3-30.7 | 5-6% | 15% |
| Always the favourite | 31.1-31.8 | under 1% | 1-4% |
| Random pick | 16 | never | never (in 300+ seasons) |
| Always a longshot + carrot | 4.5 | never | never |

- **Skill clearly beats luck:** a good player scores about twice a random one; random and longshot-spam
  players never reached the top 3.
- **But #1 among good players is partly luck:** "always the favourite" scores as much as the best styles yet
  almost never finishes #1. The top spot goes to good players who also hit a big upset (a winner pays up
  to 110, 2nd pays 20). Longer seasons (90 days) and a smaller upset bonus (50) did not change that.
- **What a pro does:** tip every day (a missed day is 0 and the season adds up), read the going (who loves
  today's track, distance and crowd), back a strong horse the crowd is ignoring rather than the obvious
  favourite, never spam longshots.
- **Done 29 Nov: "Sharpest tipsters" standings, ranked by top-3 rate** (minimum 7 races; ties: points per
  race). Ranking by points per race would copy the season table (in the sim everyone plays every day).
  Ranked by top-3 rate, the best readers of the going reach #1 most often (5.7%), steady
  favourite-backers get credit (2% #1, 7.5% top 3, up from under 1%), and one lucky upset matters less.
  The season table stays as it is (totals reward showing up every day). Hit rate also shown per player.

### 9. Pre-race takes (29 Nov), built

Ejin: games like Ruin It get people commenting; ours should keep the thread busy before the race too.
After tipping, "Post your take" posts the player's tip (+ one optional line) as their own comment under the
app's pinned "pre-race takes" comment. After the race, the results comment names who called the winner and
the first 10 get a "Called it" reply (spoiler tagged). One per player per race, no links, 200 characters.
Backend done (`POST /api/take`); UI is U13 in replay-guide.

### 10. Community vote on tomorrow's race (30 Nov), replaced by point 11

Research on past Devvit winners and top Reddit games (Games with a Hook winners, Pixelary, Riddonkulous,
Delta-V Racing, Gradient Descent): they share a daily hook, doing it together, leaderboards and an easy start,
and most also let **players make the content**. We have the rest; that last one is our gap (only mods shape horses).

Idea: after today's race, the results screen asks one question about tomorrow, one tap per player:
- track (dry / wet / night / snow), or
- which of 3 wildcard horses joins the field, or
- a horse name from 3 player suggestions.

At the daily rollover the winning option goes on tomorrow's card, shown as
"🗳️ Track chosen by r/daily_derby: Snow (62%)". Why: part of the race is made by the community, voters
come back to see their pick play out, and the vote gets argued in the thread.

Watch out: a track vote changes which horses are strong, so players may vote for their planned tip's
conditions (fun, but check it in the season sim first). New backend + UI work, so not before the Dec 3
freeze. Decide at the end with the other points.

### 11. Guest horses rotate in, picked by us (1 Dec), built

Ejin: the same six get boring early; rotate horses by the race and the weather to make races closer, our side,
not a player vote. Each day two of Alen's 12 guest horses take two regulars' lanes. The server tries 36
line-ups against the day's track, distance and crowd (120 simulated races each) and keeps the most open one
(widest spread of win chances). Rules: Mod Studio horses run unless there's no choice; a regular benched
yesterday runs today; a guest who ran in the last 2 days rests. Guests keep their own form (by guest id);
a benched regular gets 0 for that race, and storylines skip it.

200-day sim (scratchpad rotation_sim.ts): favourite's win chance 47% → 36%, horses with a real (10%+) chance
3.0 → 3.9. Skill still pays: tipping the model's favourite makes the top 3 78% of the time (89% with the fixed
six), random picks 47%. Each regular sits out 16–40% of days, each guest runs 12–20% of days.

## Things that work (keep)
- Bells: 🔔 pop-ups now show, and a strong horse can still win through them.
- Carrot pop-up exactly when the carrots start keeping the horse faster, then the overtake. Players
  can see the crowd change the race.

## Dec 3: horse-name claims switched off for the hackathon
Putting your Reddit username on a horse is off (`NAME_CLAIMS_ENABLED = false` in `src/shared/stable.ts`). It was the
riskiest piece for judging: usernames leaking onto cards, results and comments, long names breaking layouts, and a
Mod Studio bug that could make a one-day name permanent. The Stable Shop keeps hats, neckwear and hooves. The claim
code is kept; flip the flag to bring the Name tab back after judging.

## Dec 5: does reading the card pay?
3000 simulated races (fixed six, 20 players picking roughly by the form guide). Points per race: random pick 18.5
(wins 17%), the model's favourite 38.1 (wins 47%), best value (chance × payout) 39.2. So a perfect card reader
scores about twice a random picker. With guest rotation the favourite is weaker (36%, see above), so the gap is a bit
smaller. The open question is whether a *human* reading the card can find that favourite: that's what Ejin's and
Alen's daily pick notes are for (handed over Dec 7 morning). Recommended against 5 races a day: the whole game keys off
the UTC date, and the live demo sub would show judges five "daily" posts a day.

## Dec 5: how much each card factor matters (6000 simulated races each)
- **Going** is the biggest: Bella Rose wins 2.8% on dry, 42.5% on mud.
- **Speed/stamina:** +1 speed takes Lady Zoom from 15.5% to 31.9%; +1 stamina to 28.4%.
- **Nerves** only count with a loud crowd: Sir Biscuit 17.8% → 12.5%, Starlight Prism 22.2% → 14.1% (about a third
  of their chance gone; roughly a third of one stat point). Quiet crowd: no effect.
- **Mood** has no effect of its own: it's a one-line summary of going (weight 2), distance and nerves (weight 1 each).
- **Form** (past finishes) isn't read by the engine; it only hints at stats and going through past results.

## Dec 8: win rate of every horse (12,000 simulated races)

Random fields of 6 from all 18 horses, random conditions, no carrots or bells. A fair share is 17%.

- **Track fit decides a lot:** horses that love the track win 35%, neutral 12%, hate it 1%. Distance too: Duke Thunder wins 29% of sprints and 1% of marathons.
- **Nerves barely matter:** nervous horses win 15% with a quiet crowd and 11% with a loud one (calm horses: 17% and 19%).
- **Outliers:** Mr. Overtime (3/5, calm, loves mud) wins 38% overall and 75% in mud; Velvet Relay (3/5, calm) 26%. Weakest: Pocket Rocket 10%, Marble Riot 11%.
- Starlight Prism wins 16%: average. In the Dec 4–8 real fields it was a long shot (2–13%). A practice carrot (crowd of 20) lifts it to 86% in a snow marathon.
- **Fixed (engine 1.5):** the loud-crowd stumble chance for nervous horses went 0.0028 → 0.006. Nervous horses now win 15% with a quiet crowd and 8% with a loud one (Starlight Prism 19% → 9%). The balance test's favourite cap went 65% → 70%: King Midnight wins 68% of loud night marathons (loves night, stamina 5, calm, rivals jumpy).
