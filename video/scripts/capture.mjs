// Captures stills of the real game (local dev server on :5173) for the Devpost video,
// plus where the key elements sit on each still (public/shots/rects.json, 0..1 of the image).
// Run from the video folder: node scripts/capture.mjs
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = new URL('../public/shots/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const W = 1328;
const H = 882;
const BASE = 'http://localhost:5173/game.html?seed=20261208';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('daily_derby_paddock_guide_v1', 'true');
  } catch {}
});
const page = await ctx.newPage();
const wait = (ms) => page.waitForTimeout(ms);
const click = (sel) => page.evaluate((s) => document.querySelector(s)?.click(), sel);
const rects = {};

/** Saves a screenshot and the rects (0..1) of the given selectors on it. */
const shot = async (name, selectors = []) => {
  await wait(700);
  await page.screenshot({ path: new URL(`${name}.png`, OUT).pathname.slice(1) });
  rects[name] = await page.evaluate(
    ({ sels, w, h }) =>
      sels.map((s) => {
        const r = document.querySelector(s)?.getBoundingClientRect();
        return r ? { sel: s, x: r.left / w, y: r.top / h, w: r.width / w, h: r.height / h } : null;
      }).filter(Boolean),
    { sels: selectors, w: W, h: H }
  );
  console.log('saved', name, JSON.stringify(rects[name]));
};

await page.goto(BASE, { waitUntil: 'networkidle' });
await wait(1500);
await click('#btn-enter-paddock');
await wait(1200);

const tabs = (await page.$$('[role="tablist"] [role="tab"]')).slice(0, 6);
for (const [i, tab] of tabs.entries()) {
  await tab.evaluate((el) => el.click());
  await wait(500);
  await shot(`paddock-horse-${i + 1}`, ['#hero-mud-box', '#hero-nerves-box', '#btn-carrot']);
}

// Our pick in the race clip is Sunday Fanfare (the first runner).
await tabs[0].evaluate((el) => el.click());
await wait(600);
await click('#btn-carrot');
await wait(600);
await shot('pick-carrot', ['#btn-carrot', '#btn-bell']);

await click('#btn-open-standings');
await wait(1200);
await shot('standings', ['.standings-row.is-me']);

writeFileSync(new URL('rects.json', OUT), JSON.stringify(rects, null, 2));
await browser.close();
