# Devpost submission: Daily Derby

Paste-ready text for the Devpost form. Fill the three links in "Links" first.

## Project name

Daily Derby

## Tagline (short, under 200 characters)

A new pixel-art horse race every day on Reddit. The whole subreddit picks a winner, the crowd sways the race with carrots and bells, and everyone watches the same finish.

## Links

| Field | Value |
|---|---|
| App listing | https://developers.reddit.com/apps/daily-derby |
| Demo post | _link to today's Race Day post on r/DailyDerby_ |
| Code | _GitHub repo is private: make it public or leave this out_ |
| Video | _YouTube or Vimeo link, if the form asks for one_ |

## How to test (for judges, about 2 minutes)

1. Open **today's race post** on r/DailyDerby. Read the card, pick a horse and, if you like, give a carrot or ring the bell.
2. On the track, press **▶ Practice race** to watch today's horses race right now. Your carrot or bell counts as if a crowd of 20 joined in, so you'll see the crowd change the race (runs on your device only, nothing is saved).
3. Open **yesterday's race post** [link] and press **Watch the race** for the official replay, results and the "why" lines.
4. The real race for today runs at 00:00 UTC; come back after it for your points.

## Built with

devvit, devvit-web, typescript, vite, hono, redis, html5-canvas, css

## About the project

### Inspiration

Daily games work best when everyone plays the same puzzle on the same day and then talks about it. We wanted that shared moment, but with the drama of a race: a crowd shouting at the screen as their horse makes a late run. Horse racing already has everything a daily game needs: a fresh card each day, form to study, conditions that change the odds of who wins, and a finish everyone watches together.

### What it does

Every day Daily Derby opens a new race post in the subreddit.

- **Read the card.** Each race has its own track (dry, muddy, snow or night), distance (sprint, mile or marathon) and crowd (quiet or loud). Six horses run: four regulars and two rotating guest horses, each with speed, stamina, nerves, track preferences and recent form. A paddock report and storylines built from real past results hint at who suits today.
- **Pick a winner.** One pick per player per race, locked in.
- **Sway the crowd.** Optionally give a 🥕 carrot to a horse (extra stamina for the finish) or ring the 🔔 bell at a rival (nervous horses in a loud crowd may stumble). The more players agree, the stronger the effect, so the comments become a place to plan.
- **Watch the race.** At 00:00 UTC the race runs once, on the server, from a private seed plus the crowd's actions. Every player sees exactly the same race as a pixel-art replay with live commentary, slow-motion close finishes, photo finishes and crowd cut-ins when a carrot or bell changes the race. Results stay hidden until you watch or skip.
- **Why did that happen?** After the race, plain-language "why" lines explain the result: the favourite hated the mud, the leader faded in the final furlong, the crowd's carrots carried an outsider home.
- **Come back tomorrow.** Points (more for a winner fewer people picked), daily streaks, season and "sharpest picker" leaderboards, and a Top Runners table for the horses. Playing earns Hay to spend in the Stable Shop on pixel-art hats, scarves and ribbons for the horse you picked.
- **For moderators.** A Mod Studio lets moderators rename and restyle the regular horses (looks only, stats stay locked), plus anonymous usage stats from the subreddit menu. Everything else runs by itself: a scheduler opens each day's post, runs the race and pins a spoiler-tagged results comment.

### How we built it

- **Devvit Web** for the post, menus, scheduler and triggers, with a **Hono** server and **Redis** for all game state.
- **One race engine shared by server and client** (TypeScript). It's deterministic: the same seed and crowd actions always give the same race, so the server decides the result once and every client replays it frame for frame.
- **All the art is drawn in code** on HTML canvas: pixel horses, jockeys, the grandstand crowd, weather and the track. Moderator looks and Stable Shop accessories are drawn onto the same sprites.
- **Balance by simulation.** A simulator runs thousands of races so we could tune the engine: about 40 to 50% of races finish within a length, the favourite wins a bit under half the time, and a coordinated crowd can carry an outsider home without making it automatic.
- **Privacy and data rules built in:** race data expires after 30 days, deleted posts and comments remove their data, and deleted accounts are scrubbed everywhere.

### Challenges we ran into

- **Making one race feel live for everyone.** A race that runs once on the server has to look like a live broadcast on every device. We store the race's phase timings and replay them on the client with camera moves, slow motion and photo finishes.
- **Close finishes.** Early engine versions produced runaway winners. Simulation showed why (fixed form for the whole race spread the field), and retuning raised races decided by under a length from about 27% to about 40%.
- **Small inline posts.** The game has to work inside a Reddit post on a phone, as small as 288 by 512 pixels, without scrolling sideways or losing the leaderboard's last rows.

### Accomplishments that we're proud of

- A complete daily loop that runs on its own: new post, picks, crowd actions, race, results comment, leaderboards, and back again tomorrow.
- A crowd mechanic that turns the comments into part of the game.
- Every pixel of art drawn in code, and a replay that feels like watching a real race.

### What we learned

- Simulation beats guessing: every engine change was checked against thousands of races before it shipped.
- Daily games live or die on the "come back tomorrow" hook: streaks, a forecast of tomorrow's track, and results that tell a story.

### What's next for Daily Derby

- Get through Reddit's app review and open r/DailyDerby to everyone.
- Seasons with a champion horse and a champion picker.
- More guest horses, and community-voted names for new runners.

## Before you submit

- [ ] r/DailyDerby is public and has fewer than 200 members (the demo post must be in a small subreddit).
- [ ] Demo post link opens today's race post.
- [ ] Screenshots or the poster (`docs/subreddit/poster-1080x1350.png`) added to the gallery.
- [ ] Teammate Alen added to the Devpost project.
- [ ] Submitted before Dec 8, 2026, 6:00 PM PT.
