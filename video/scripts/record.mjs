// Records a real practice race from the local game (dev server on :5173) at 1920x1080.
// 1) finds a practice seed where our pick gets a carrot moment, a rival gets belled, and the finish is close;
// 2) picks that horse with a carrot, locks it in, presses Practice race and records the screen (CDP screencast);
// 3) writes public/clips/race-hd.mp4 at 30 fps.
// Run from the video folder: node scripts/record.mjs [pageSeed]
import { chromium } from 'playwright-core';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const PAGE_SEED = Number(process.argv[2] || 20261208);
const FRAMES = new URL('../clips/frames/', import.meta.url);
const framesDir = FRAMES.pathname.slice(1);
rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
// A 1104x621 window scaled 1.739x: the game (capped at ~1040px wide) fills a 1920x1080 frame.
const ctx = await browser.newContext({ viewport: { width: 1104, height: 621 }, deviceScaleFactor: 1920 / 1104 });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('daily_derby_paddock_guide_v1', 'true');
    localStorage.setItem('daily_derby_skip_intro_v1', 'true');
  } catch {}
  // Hide the local-only dev bar.
  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style');
    st.textContent = '#local-dev-bar{display:none!important}';
    document.head.appendChild(st);
  });
});
const page = await ctx.newPage();
const wait = (ms) => page.waitForTimeout(ms);
await page.goto(`http://localhost:5173/game.html?seed=${PAGE_SEED}&mode=expanded`, { waitUntil: 'networkidle' });
await wait(1500);

// ---- 1. Find a good practice race ----
const best = await page.evaluate(async () => {
  const api = await import('/api.ts');
  const card = await api.fetchToday();
  const crowd = await api.fetchCrowd(card.day);
  const realRandom = Math.random;
  let best = null;
  for (let h = 0; h < card.horses.length; h++) {
    const horse = card.horses[h];
    for (let k = 0; k < 600; k++) {
      const r = (k + 0.5) / 600;
      Math.random = () => r;
      const res = api.practiceResult(card, crowd, { kind: 'carrot', horseId: horse.id });
      Math.random = realRandom;
      if (res.order[0] !== horse.id) continue;
      const carrot = res.events.some((e) => e.kind === 'carrot' && e.horseId === horse.id);
      const bells = res.events.filter((e) => e.kind === 'bell').length;
      const close = res.replay?.photo ? 2 : res.replay?.closeFinish ? 1 : 0;
      const score = (carrot ? 4 : 0) + Math.min(bells, 2) * 2 + close * 3 + (res.margin < 0.5 ? 1 : 0);
      if (!best || score > best.score) best = { score, r, tab: h, horse: horse.name, carrot, bells, close, margin: res.margin, conditions: card.conditions };
    }
  }
  return best;
});
console.log('best race:', JSON.stringify(best));

// ---- 2. Pick that horse with a carrot and lock in ----
const tabs = (await page.$$('[role="tablist"] [role="tab"]')).slice(0, 6);
await tabs[best.tab].evaluate((el) => el.click());
await wait(700);
await page.evaluate(() => document.getElementById('btn-carrot')?.click());
await wait(700);
await page.evaluate(() => document.getElementById('btn-lock-tip')?.click());
await wait(2000);

// ---- 3. Record the practice race ----
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  frames.push({ data, t: metadata.timestamp });
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
await wait(1500);
// The practice race takes its seed from one Math.random() call: make that call return our pick's race.
await page.evaluate((r) => {
  const real = Math.random;
  let used = false;
  Math.random = () => (used ? real() : ((used = true), r));
  document.getElementById('btn-practice-race')?.click();
}, best.r);
await page.waitForFunction(() => /PRACTICE FINISH|PHOTO FINISH|OFFICIAL FINISH/.test(document.getElementById('hud-phase-label')?.textContent || ''), null, { timeout: 90000 });
await wait(3500); // the rest of the field, then back at the gates with the "who won" toast
await cdp.send('Page.stopScreencast');
await browser.close();

// ---- 4. Frames -> 30 fps MP4 ----
const t0 = frames[0].t;
let list = '';
frames.forEach((f, i) => {
  const name = `f${String(i).padStart(5, '0')}.jpg`;
  writeFileSync(framesDir + name, Buffer.from(f.data, 'base64'));
  const next = frames[i + 1]?.t ?? f.t + 1 / 30;
  list += `file '${name}'\nduration ${(next - f.t).toFixed(4)}\n`;
});
writeFileSync(framesDir + 'list.txt', list);
const span = frames[frames.length - 1].t - t0;
console.log(`${frames.length} frames over ${span.toFixed(1)}s = ${(frames.length / span).toFixed(1)} fps captured`);
mkdirSync(new URL('../public/clips/', import.meta.url).pathname.slice(1), { recursive: true });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', framesDir + 'list.txt', '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', new URL('../public/clips/race-hd.mp4', import.meta.url).pathname.slice(1)]);
writeFileSync(new URL('../public/clips/race-hd.json', import.meta.url), JSON.stringify({ ...best, captureFps: frames.length / span }, null, 2));
console.log('wrote public/clips/race-hd.mp4');
