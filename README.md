# Daily Derby

**A daily pixel-art horse race your whole subreddit predicts together.** Every day one race post goes up. Read the track, tip a horse, and give the crowd's carrot or bell to any runner. At midnight UTC the race runs, and everyone watches the same result. Free points and Hay only: nothing is bought, staked or cashed out.

## How to play

1. **Open today's race post.** Check the track (dry, muddy, snow or night), the distance (sprint, mile or marathon) and the crowd (quiet or loud), plus the six runners with their form and track fit.
2. **Tip one horse.** You get one tip per race, and it locks in.
3. **Add one crowd action (optional):**
   - 🥕 **Carrot** a horse to give it extra stamina for the finish.
   - 🔔 **Ring the bell** at a horse to rattle it. Nervous horses in a loud crowd stumble more.

   The more of the subreddit that agrees, the stronger the effect, so coordinating in the comments works.
4. **See the crowd.** After you tip, you see how many people backed each horse and where the carrots and bells went.
5. **Try a practice race (optional).** After you tip, press **▶ Practice race** on the track to watch today's horses race right away, with today's carrots and bells. Your own carrot or bell counts as if a full crowd of 20 joined in, so you can see what it does. It runs on your device only, with a random result each time, and nothing is saved: the real race and your points are untouched.
6. **Watch the race.** Tips close at 00:00 UTC and the race runs. Watch it live at post time, or catch the slow-motion replay later with crowd close-ups and photo finishes. Results stay hidden until you watch, or until you choose to skip.
7. **Check tomorrow's forecast.** Each post forecasts the next race's track and distance, for example "70% muddy". It's honest, not certain.

## Scoring and Stable Shop

| Result | Points |
|---|---|
| Your horse wins | 30 + up to 80 more. The fewer players who picked it, the more you get. A win always beats 2nd place. |
| Your horse is 2nd | 20 |
| Your horse is 3rd | 10 |

Backing a long shot that wins pays the most. Points add up on the **season leaderboard**, alongside each horse's record.

Tipping and finishing on the podium also earn **Hay** and build your daily **streak**. Spend Hay in the **Stable Shop** on pixel-art accessories (hats, scarves and ribbons). Everything is earned by playing.

## Sharing and flair (always your choice)

- **Share my result** posts your result as a reply under the pinned results comment, under your own username. It only happens when you tap the button and confirm.
- **Top Tipster flair** is off by default. Turning it on shows your season points as subreddit flair. Turning it off removes it.

## How the race works

The race engine is deterministic: each day's race is decided by a private seed for that day and subreddit, plus the crowd's carrots and bells. Every viewer sees the exact same race, and a race can only be run once. Each horse has speed, stamina, nerves and track preferences, along with a random good or bad day, so favourites usually do well while upsets still happen. When the crowd swings the race, the commentary calls it out: "🥕 Carrot power!", "🔔 The bell rings out!".

## For moderators

**Setup:** install the app on your subreddit. The first race post appears right away. After that, a new post opens every day, each race runs after 00:00 UTC, and a spoiler-tagged results comment is pinned on the post. No other setup is needed.

**Moderator menu items:**

| Item | Where | What it does |
|---|---|---|
| Create Daily Derby Post | Subreddit menu | Opens today's race post, or creates it if it's missing (for example after you deleted it). Never creates duplicates. |
| Daily Derby usage stats | Subreddit menu | Anonymous counts for the last 7 race days: players, tips, carrots, bells, replays watched, shares. |
| Reset horses to original | Subreddit menu | Undoes every Mod Studio change (names and looks), from today's race if it hasn't run. Tips already made still count. |

**Good to know:**
- If you delete a race post, its race data is deleted too, and the app won't post that day's race again by itself.
- The pinned results comment hides the winner behind spoiler tags, so the replay stays a surprise.

## Data and privacy

- **What's stored:** tips, points, Hay, streaks, Stable Shop unlocks, display names for the leaderboard, and your flair choice. Each race day's data expires after **30 days**.
- **Deleted posts and comments:** when a post or comment is deleted, everything the app stored about it is removed.
- **Deleted accounts:** the app checks regularly for deleted accounts and removes the account's ID, name, totals and records everywhere.
- **Usage stats:** plain counts with no usernames.
- **Nothing leaves Reddit:** the app sends no data to outside services.

## Report a problem

Use **Report a problem** at the bottom of the game to open a message to the subreddit's moderators, or message the moderators directly.

## Credits

Built for the Reddit Devvit hackathon by **Ejin** (backend, race engine, Devvit) and **Alen Joby** (design, pixel art, UI, animations, audio). Built with Devvit Web, Hono, Vite and TypeScript.
