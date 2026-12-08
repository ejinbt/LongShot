# Daily Derby: Devpost video

A 60 s, 1920×1080 video made with [Remotion](https://www.remotion.dev): real game screens with zoom highlights,
a practice race recorded straight from the game, captions, and an original chiptune.

With the game running locally (`npm run dev:ui` in the repo root, on :5173):

1. `npm run capture`: screens of the paddock and leaderboards, plus where key buttons sit (`public/shots/`).
2. `npm run record`: finds a practice race with a carrot, bells and a close finish, records it at 1920×1080 (`public/clips/race-hd.mp4`).
3. `npm run music`: writes the background song (`public/music.wav`).
4. `npm run render`: writes `out/daily-derby-devpost.mp4` (`npm run studio` to preview and tweak).

Scenes, captions and timing live in `src/DerbyVideo.tsx`. Clips, music and renders are not in git; the scripts make them again.
Rendering uses Chrome; add `--browser-executable="C:/Program Files/Google/Chrome/Application/chrome.exe"` to use the installed one.
