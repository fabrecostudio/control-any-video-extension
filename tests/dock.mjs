import { chromium } from 'playwright';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './server.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(here, '..');
const mock = (f) => fs.readFileSync(path.join(here, 'site/mock', f), 'utf8');
const shots = process.argv[2];
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'cav-')), {
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chromium' }),
  headless: true, viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--autoplay-policy=no-user-gesture-required'],
});
// HTTPS pages can't load the http test server's video (mixed content), so serve it over a routed https URL.
const video = fs.readFileSync(path.join(here, 'site/v.webm'));
await ctx.route('https://cdn.cav.test/v.webm', (r) => {
  const m = /bytes=(\d*)-(\d*)/.exec(r.request().headers().range || '');
  const s = m ? +m[1] || 0 : 0;
  const e = m && m[2] ? +m[2] : video.length - 1;
  r.fulfill({
    status: m ? 206 : 200,
    headers: { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${s}-${e}/${video.length}` } : {}) },
    body: video.subarray(s, e + 1),
  });
});
// Serve layout mocks on the real hostnames so the site templates kick in.
await ctx.route(/https:\/\/www\.instagram\.com\/reels\/.*/, (r) => r.fulfill({ contentType: 'text/html', body: mock('instagram-reels.html') }));
await ctx.route('https://www.instagram.com/', (r) => r.fulfill({ contentType: 'text/html', body: mock('instagram-feed.html') }));
await ctx.route(/https:\/\/www\.youtube\.com\/watch.*/, (r) => r.fulfill({ contentType: 'text/html', body: mock('youtube-watch.html') }));
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!cond) fail++; };
const siteInfo = (page) => sw.evaluate(async (url) => {
  const [tab] = await chrome.tabs.query({ url });
  const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.__cav.siteInfo() });
  return r.result;
}, page.url());
const docks = (page) => sw.evaluate(async (url) => {
  const [tab] = await chrome.tabs.query({ url });
  const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.__cav.docks() });
  return r.result;
}, page.url());
const rectOf = (page, sel) => page.locator(sel).boundingBox();
const time = (page, sel) => page.$eval(sel, (v) => v.currentTime);

// Instagram feed
const ig = await ctx.newPage();
await ig.goto('https://www.instagram.com/');
await ig.waitForFunction(() => document.getElementById('v1').currentTime > 0.5);
await sleep(1500);
let ds = await docks(ig);
const v1 = await rectOf(ig, '#v1');
const shown = ds.filter((d) => d.shown);
check('feed: exactly one dock (carousel hidden slide and off-screen post skipped)', shown.length === 1, JSON.stringify(ds.map((d) => [d.place, d.shown])));
const d1 = shown[0];
check('feed: dock to the right of the video, always visible', d1?.place === 'right' && d1.box.x >= v1.x + v1.width && d1.box.x < v1.x + v1.width + 20, JSON.stringify(d1?.box));
if (shots) await ig.screenshot({ path: `${shots}/dock-instagram-feed.png` });
let before = await time(ig, '#v1');
await ig.mouse.click(d1.box.x + 23, d1.box.y + 144 + 13); // +10
await sleep(700);
let after = await time(ig, '#v1');
check('feed: dock +10 seeks', after - before > 9 && after - before < 12, `${before.toFixed(1)} -> ${after.toFixed(1)}`);
// Progress bar on Instagram
check('feed: progress bar along the bottom of the video', d1.bar && Math.abs(d1.bar.y + d1.bar.h - (v1.y + v1.height)) <= 4 && d1.bar.w > v1.width - 30, JSON.stringify(d1.bar));
await ig.mouse.click(d1.bar.x + d1.bar.w * 0.5, d1.bar.y + d1.bar.h - 6);
await sleep(800);
after = await time(ig, '#v1');
check('feed: clicking the middle of the progress bar jumps to ~50%', after > 58 && after < 64, `t=${after.toFixed(1)}`);
await ig.mouse.move(d1.bar.x + 10, d1.bar.y + d1.bar.h - 6);
await ig.mouse.down();
await ig.mouse.move(d1.bar.x + d1.bar.w * 0.25, d1.bar.y + d1.bar.h - 6, { steps: 8 });
if (shots) await ig.screenshot({ path: `${shots}/seekline-drag.png` });
await ig.mouse.up();
await sleep(800);
after = await time(ig, '#v1');
check('feed: dragging the progress bar scrubs to ~25%', after > 28 && after < 34, `t=${after.toFixed(1)}`);
await ig.mouse.click(d1.box.x + 23, d1.box.y + 84 + 13); // play/pause
await sleep(300);
check('feed: dock play/pause', await ig.$eval('#v1', (v) => v.paused));
await ig.evaluate(() => {
  const m = document.createElement('div');
  m.setAttribute('role', 'dialog');
  m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center';
  m.innerHTML = '<div style="width:600px;height:400px;background:#222;color:#fff">comentários</div>';
  document.body.appendChild(m);
});
await sleep(800);
ds = await docks(ig);
check('feed: dock hides when a dialog covers the video', ds.every((d) => !d.shown), JSON.stringify(ds.map((d) => d.shown)));

// Narrow window: no room on either side -> falls back to inside
await ig.evaluate(() => document.querySelector('[role=dialog]').remove());
await ig.setViewportSize({ width: 560, height: 800 });
await ig.evaluate(() => { document.querySelector('nav').style.display = 'none'; document.querySelector('main').style.marginLeft = '0'; document.querySelector('aside').style.display = 'none'; });
const vr = await rectOf(ig, '#v1');
await ig.mouse.move(vr.x + vr.width / 2, vr.y + vr.height / 2);
await sleep(1200);
ds = await docks(ig);
check('feed narrow: falls back to inside dock on hover', ds.some((d) => d.shown && d.place === 'inside'), JSON.stringify(ds.map((d) => [d.place, d.shown])));
await ig.setViewportSize({ width: 1280, height: 800 });

// Instagram reels
const reels = await ctx.newPage();
await reels.goto('https://www.instagram.com/reels/abc123/');
await reels.waitForFunction(() => document.getElementById('r1').currentTime > 0.5);
await sleep(1500);
ds = await docks(reels);
const r1 = await rectOf(reels, '#r1');
check('reels: dock on the left (action column is on the right)', ds.length === 1 && ds[0].shown && ds[0].place === 'left' && ds[0].box.x + ds[0].box.w <= r1.x, JSON.stringify(ds));
if (shots) await reels.screenshot({ path: `${shots}/dock-instagram-reels.png` });

// YouTube watch: native controls, no dock
const yt = await ctx.newPage();
await yt.goto('https://www.youtube.com/watch?v=x');
await yt.waitForFunction(() => document.getElementById('y1').currentTime > 0.5);
await sleep(1500);
ds = await docks(yt);
check('youtube watch: no dock', ds.length === 0, JSON.stringify(ds));

// Generic site: inside, only on hover
const gen = await ctx.newPage();
await gen.goto('http://127.0.0.1:8765/block.html');
await gen.waitForFunction(() => document.getElementById('v').currentTime > 0.5);
await gen.mouse.move(900, 600);
await sleep(1500);
ds = await docks(gen);
check('generic: hidden without hover', ds.length === 1 && !ds[0].shown && ds[0].place === 'inside', JSON.stringify(ds));
const gv = await rectOf(gen, '#v');
await gen.mouse.move(gv.x + gv.width / 2, gv.y + gv.height / 2);
await sleep(300);
ds = await docks(gen);
check('generic: shown on hover inside the video', ds[0].shown && ds[0].box.x >= gv.x && ds[0].box.x < gv.x + 30, JSON.stringify(ds));
if (shots) await gen.screenshot({ path: `${shots}/dock-generic.png` });
before = await time(gen, '#v');
await gen.mouse.click(ds[0].box.x + 23, ds[0].box.y + 144 + 13); // +10, on a page that reverts seeks
await sleep(2000);
after = await time(gen, '#v');
check('generic: dock +10 survives anti-skip page', after - before > 9 && after - before < 14, `${before.toFixed(1)} -> ${after.toFixed(1)}`);

check('generic: no progress bar (site template off)', ds.every((d) => !d.bar), JSON.stringify(ds));

// Language
check('language: browser default is English', (await siteInfo(ig)).template === 'Instagram (feed)');
await sw.evaluate(() => chrome.storage.sync.set({ language: 'pt' }));
await sleep(300);
check('language: switching to Portuguese', (await siteInfo(ig)).template === 'Instagram (feed)' && (await siteInfo(gen)).template === 'Padrão');
await sw.evaluate(() => chrome.storage.sync.set({ language: 'es' }));
await sleep(300);
check('language: switching to Spanish', (await siteInfo(gen)).template === 'Predeterminado');
await sw.evaluate(() => chrome.storage.sync.set({ language: 'auto' }));

// Progress bar global toggle
await sw.evaluate(() => chrome.storage.sync.set({ seekbarEnabled: false }));
await sleep(600);
ds = await docks(ig);
check('options: turning the progress bar off hides it', ds.every((d) => !d.bar), JSON.stringify(ds.map((d) => d.bar)));
await sw.evaluate(() => chrome.storage.sync.set({ seekbarEnabled: true }));

// Per-site toggle
await sw.evaluate(() => chrome.storage.sync.set({ dockDisabledHosts: ['www.instagram.com'] }));
await sleep(600);
ds = await docks(ig);
check('toggle: disabling the site removes its docks', ds.length === 0, JSON.stringify(ds));
await sw.evaluate(() => chrome.storage.sync.set({ dockDisabledHosts: [] }));

await ctx.close();
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
