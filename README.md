# Daily Derby

**A daily pixel-art horse race your whole subreddit predicts together.** Every day one race post goes up. Read the track, pick a horse, and give the crowd's carrot or bell to any runner. At midnight UTC the race runs, and everyone watches the same replay. Free points only: nothing is bought, staked or cashed out.

## How to play

1. **Open today's race post.** You get the track (dry, muddy, snow or night), the distance (sprint, mile or marathon) and the crowd (quiet or loud), plus the six runners with their form and how they like the conditions.
2. **Tip one horse.** You get one tip per race, and it locks in.
3. **Add one crowd action (optional):**
   - 🥕 **Carrot** a horse to give it more stamina for the finish.
   - 🔔 **Ring the bell** at a horse to rattle it. Nervous horses in a loud crowd stumble more.

   The more of the subreddit that agrees, the stronger the effect, so coordinating in the comments works.
4. **See the crowd.** After you tip, you see how many people backed each horse and where the carrots and bells went.
5. **Watch the race.** Tips close at 00:00 UTC and the race runs. Results stay hidden until you watch the replay, or until you choose to skip it.
6. **Check tomorrow's forecast.** Each post forecasts the next race's track and distance, for example "70% muddy". It's honest but not certain.

## Scoring

| Result | Points |
|---|---|
| Your horse wins | 10 + up to 100 more. The fewer players who picked it, the more you get. |
| Your horse is 2nd | 20 |
| Your horse is 3rd | 10 |

Backing a long shot that wins pays the most. Points add up on the **season leaderboard**, alongside each horse's record.

## Sharing and flair (always your choice)

- **Share my result** posts your result as a reply under the pinned results comment, under your own username. It only happens when you tap the button and confirm.
- **Top Tipster flair** is off by default. Turning it on shows your season points as subreddit flair. Turning it off removes it.

## How the race works

The race engine is deterministic: a day's race is decided by a private seed for that day and subreddit, plus the crowd's carrots and bells. Every viewer sees the exact same race, and a race can only be run once. Each horse has speed, stamina, nerves and track preferences, and each has a random good or bad day, so favourites usually do well but upsets happen. When the crowd changes the race, the commentary says so: "🥕 Carrot power!", "🔔 The bell rings out!".

## For moderators

**Setup:** install the app on your subreddit. The first race post appears right away. After that, a new post opens every day, each race runs after 00:00 UTC, and a spoiler-tagged results comment is pinned on the post. There's no other setup.

**Moderator menu items:**

| Item | Where | What it does |
|---|---|---|
| Create Daily Derby Post | Subreddit menu | Opens today's race post, or creates it if it's missing (for example after you deleted it). It never creates duplicates. |
| Daily Derby usage stats | Subreddit menu | Anonymous counts for the last 7 race days: players, tips, carrots, bells, replays watched, shares. |

**Good to know:**
- If you delete a race post, its race data is deleted too, and the app won't post that day's race again by itself.
- The pinned results comment hides the winner behind spoiler tags, so the replay stays a surprise.

## Data and privacy

- **What's stored:** tips, points and season totals, display names for the leaderboard, and your flair choice. Each race day's data expires after **30 days**.
- **Deleted posts and comments:** when a post or comment is deleted, everything the app stored about it is removed.
- **Deleted accounts:** the app checks regularly for deleted accounts and removes the account's ID, name, totals and records everywhere.
- **Usage stats:** they're plain counts with no usernames.
- **Nothing leaves Reddit:** the app sends no data to outside services.

## Report a problem

Use **Report a problem** at the bottom of the game, which opens a message to the subreddit's moderators, or message the moderators of the subreddit directly.

## Credits

Built for the Reddit Devvit hackathon by **Ejin** (backend, Devvit) and **Alen Joby** (design, pixel art, UI). Built with Devvit Web, Hono, Vite and TypeScript.
