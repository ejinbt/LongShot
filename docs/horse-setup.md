# Horse setup: moderators name and style their own horses

Each subreddit makes the six horses its own: a movie sub names them after actors, a Marvel sub after
characters, any sub after its memes. The whole community then has a side to cheer for, and the underdog
story writes itself ("Doctor Doom" against a powerless "Elena", and the crowd carrots Elena home).
Moderators only, so no trolls.

Status (28 Nov): **backend done and live in playtest**. **UI to do (Alen)**: see "UI tasks" below.

## What a moderator can change

Subreddit ⋯ menu → **Set up the horses** (moderators only):

1. Pick a horse (slot 1-6).
2. Edit it:
   - **Name**: 2-20 characters, letters, numbers, spaces and simple punctuation (`' . - & ! ?`). Refused:
     links, `r/`, `u/`, `@`, and a name another horse already has.
   - **Coat colour**: 12 choices.
   - **Rider colour** (silks): 12 choices.
   - **Build** (stats): one of 6 templates. No free numbers, so every build is one we have balanced.
   - **Reset this horse to its default**.
3. After saving: each horse's win chance over all tracks and distances (no crowd), with a warning if one
   horse would win over 35% or under 5%. It warns, it doesn't block: each subreddit can find its own "meta".

Changes start from the **next race day**. Today's card is frozen.

## Builds

| Build id | Label (`type`) | Speed | Stamina | Mud | Snow | Night | Nerves | Default horse |
|---|---|---|---|---|---|---|---|---|
| `sprinter` | Sprinter | 5 | 2 | hates | hates | loves | calm | 1 Duke Thunder |
| `mudlark` | Mud & snow stayer | 2 | 4 | loves | loves | neutral | calm | 2 Bella Rose |
| `scrapper` | Nervy mudder | 3 | 3 | loves | loves | hates | nervous | 3 Sir Biscuit |
| `nightflyer` | Night flyer | 4 | 3 | neutral | neutral | loves | calm | 4 Lady Zoom |
| `stayer` | Marathon stayer | 2 | 5 | neutral | neutral | loves | calm | 5 King Midnight |
| `star` | Dry-track star | 4 | 4 | hates | neutral | neutral | nervous | 6 Starlight Prism |

Fields tested with the engine (win chance over all conditions):

| Field | Win chances |
|---|---|
| default | 21 / 18 / 13 / 15 / 16 / 18% |
| six stars | 14-18% each (an all-max field is just an even field) |
| six sprinters | 14-18% each |
| one star + five mud & snow stayers | the star 34% (near the warning) |

## Colours

12 coats and 12 rider colours, ids and hex in `src/shared/builds.ts` (`COATS`, `SILKS`). The first six of
each are the default horses' colours, the same hex as the pixel art.

- Coats: bay, grey, palomino, chestnut, black, pink, white, dark brown, dun, cream, blue (fantasy), green (fantasy).
- Riders: red, blue, gold, orange, teal, purple, green, black, white, pink, navy, yellow.

## Rules behind it

- **Form history.** A horse whose name or build changed is a new horse: its form starts again (no made-up
  backstory form either), so storylines never credit "Doctor Doom" with Duke's wins. Changing only colours
  keeps the horse's history. Checked when the next card is made (`startNewHorses`).
- **Stored minimal.** Only what differs from the default is saved, so a default horse stays default if we
  retune a build later.
- **Restart** (test tool) keeps the moderator's setup; only the game data goes.
- **Stable Shop names** (claimed names) still win over the moderator's name on the day they're claimed.
  Open question: replace the claim with "players suggest, moderators approve" (see `docs/gameplay.md` point 5).

## Where it lives (backend)

| File | What |
|---|---|
| `src/shared/builds.ts` | builds, colours, `cleanName`, `setUpHorse` / `setUpField`, `fieldWinRates` |
| `src/server/core/horseSetup.ts` | Redis storage (`derby:horseSetup`), fresh form for new horses |
| `src/server/core/card.ts` | new cards use the setup |
| `src/server/routes/menu.ts` | the three forms: `/horses`, `/horses-pick`, `/horses-save` |
| `src/shared/builds.test.ts` | default field unchanged, names, the balance warning |

## What the client gets

Each horse in `/api/card` (`card.horses[i]`):

| Field | Meaning |
|---|---|
| `id` | slot 1-6 (keep using it for the sprite *shape*, silk pattern, horn etc.) |
| `name` | the moderator's name (or the default) |
| `coat` | **new**, coat colour hex. Absent on old cards: use the palette |
| `silk` | rider colour hex (now the same hex as the palettes for default horses) |
| `type` | **new**, the build label, "Sprinter" etc. Absent on old cards |
| `speed`, `stamina`, `mud`, `snow`, `night`, `nerves` | can change with the build |

## UI tasks (Alen)

Nothing about a horse may be hardcoded by id any more, except the sprite shape and silk pattern.

1. **Name from the card.** `src/client/api.ts:78` replaces `h.name` with `HORSE_PALETTES[h.id].name`: use
   `h.name`.
2. **Coat and rider colour from the card.** Derive the dark/light shades (and mane, if it should follow) from
   `coat` and `silk` by darkening/lightening. Keep markings, unicorn horn, silk pattern from the palette.
3. **Stats and fits from the card.** `game.ts:873` falls back to `HORSE_TRACK_FIT` by id: use
   `horse.mud/snow/night`.
4. **Show `type`** under the name (paddock, horse detail).
5. **Bio and pronouns** are per default horse: if `name` isn't the default name, hide the bio (or show a
   line from `type`) and use "they".

**Done when:**
- [ ] A renamed horse shows its new name everywhere: paddock, tip button, replay labels, running order, results.
- [ ] Changing coat or rider colour changes the sprite and portrait, still readable at 320 px.
- [ ] Stat pips, track-fit icons and `type` follow the card (test: edit the `horses` array in a fixture).
- [ ] Default horses look exactly as now.

## How to test on Reddit

1. Subreddit ⋯ → **Set up the horses** → pick horse 5 → name "Doctor Doom", build Sprinter, coat green,
   rider black → Save. Check the win-chance list.
2. Subreddit ⋯ → **Start next race day (test)**. The log shows `[card] new horses in slots 5`.
3. Add bots, run the race: the race calls, "why" lines and results comment say "Doctor Doom".
4. Reset horse 5 when done.

## Later (if time)

- Players suggest names (paid in Hay), moderators approve or reject; refunds on reject or after 3 days.
- Silk pattern choice (sash, hoops, chevron, diamond, stripes, star).
- Show the field's win chances to players on the card.
