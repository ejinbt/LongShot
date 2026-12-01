# Horse setup: moderators name and style their own horses

Each subreddit makes the six horses its own: a movie sub names them after actors, a Marvel sub after
characters, any sub after its memes. The whole community then has a side to cheer for, and the underdog
story writes itself ("Doctor Doom" against a powerless "Elena", and the crowd carrots Elena home).
Moderators only, so no trolls.

Status (28 Nov): **backend done**, **Mod Studio UI done (Alen, 54d46e8)**, **studio hooked up to the server** (`isMod`, `POST /api/mod/horse-setup`). Left: test on Reddit.

## What a moderator can change

Subreddit ⋯ menu → **Set up the horses** (moderators only):

1. Pick a horse (slot 1-6).
2. Edit it:
   - **Name**: 2-20 characters, letters, numbers, spaces and simple punctuation (`' . - & ! ?`). Refused:
     links, `r/`, `u/`, `@`, and a name another horse already has.
   - **Coat colour**: 12 choices.
   - **Rider colour** (silks): 12 choices.
   - **Reset this horse to its default**.
3. After saving: the six horses as they'll race from the next race day.

**Stats are locked (decided 1 Dec).** Mods change looks only: name, colours, eyes, boots. Each slot keeps its
own build (the table below), so a mod can never make a horse stronger or weaker or tilt the races they tip on.
Variety comes from the 12 guest horses rotating in (`src/shared/rotation.ts`). A `build` sent by an older
client, or stored by an older save, is ignored.

Changes start from the **next race day**. Today's card is frozen.

## Mod Studio (in the game)

Moderators also get a **Mod Studio** button in the game (Alen's UI): live preview, colour picker, image-to-palette,
eyes and boots. It shows only when `/api/today` returns `isMod: true` (checked with Reddit, cached 10 minutes).

`POST /api/mod/horse-setup` (moderators only, else 403):

```json
{ "horseId": 1, "reset": false, "name": "Iron Gallop", "coat": "#B81D24", "silk": "#F2C94C",
  "eyeColor": "#3CE8FF", "eyeStyle": "glowing", "bootColor": "#D9A638", "build": "sprinter" }
```

- `coat` / `silk`: a preset id or any `#RRGGBB`. `eyeColor` / `bootColor`: `#RRGGBB`. `eyeStyle`: classic, glowing, starry, fierce.
- A bad name, build, colour or eye style is refused (400, `error` says which), never dropped silently.
- Reply: `{ ok, appliedImmediately: false, pendingHorses, winRates: [6 numbers], message }`. The message says it starts next race
  day and carries the 35% / 5% warning.
- **Waiting changes:** for mods, `/api/today` (and the save reply) has `pendingHorses`: each horse whose saved
  setup differs from today's card, as it will race from the next race day (full horse: name, coat, silk, type,
  eyes, boots, stats; no form). Empty = nothing waiting. Use it for the "🕒 Tomorrow" badge; it survives a reload.
  A reset that hasn't raced yet also shows (back to the default).
- Same storage as the menu form. The menu form keeps the studio's custom colours, eyes and boots.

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
  backstory form either), so storylines never credit "Doctor Doom" with Duke's wins. Changing only colours,
  eyes or boots keeps the horse's history. Checked when the next card is made (`startNewHorses`).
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
| `src/server/routes/api.ts` | `isMod` on `/api/today`, `POST /api/mod/horse-setup` (Mod Studio) |
| `src/server/core/mods.ts` | moderator check (Reddit, cached 10 min) |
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
| `eyeColor`, `eyeStyle`, `bootColor` | **new**, Mod Studio looks. Absent = default |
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

Mod Studio: open today's post as a moderator → Mod Studio button shows → edit horse 1 (custom coat, glowing
eyes) → Save: the toast says "starts from the next race day". Open as a normal user: no button.
Then **Start next race day (test)**: horse 1 has the new look and the same form.

Menu form:

1. Subreddit ⋯ → **Set up the horses** → pick horse 5 → name "Doctor Doom", build Sprinter, coat green,
   rider black → Save. Check the win-chance list.
2. Subreddit ⋯ → **Start next race day (test)**. The log shows `[card] new horses in slots 5`.
3. Add bots, run the race: the race calls, "why" lines and results comment say "Doctor Doom".
4. Reset horse 5 when done.

## Later (if time)

- Players suggest names (paid in Hay), moderators approve or reject; refunds on reject or after 3 days.
- Silk pattern choice (sash, hoops, chevron, diamond, stripes, star).
- Show the field's win chances to players on the card.
