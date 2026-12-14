// Shared setup for the E2E suites: headless Chromium with the extension loaded, a local
// HTTP server with test pages, and helpers to drive the extension's UI (which lives in a
// closed shadow root, so it is reached through the content script's debug API).
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EXT = path.resolve(HERE, '../..');
export const SITE = 'http://127.0.0.1:8765';
export const SITE2 = 'http://127.0.0.1:8766';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const f of ['v.webm', 'long.webm']) {
  if (!fs.existsSync(path.join(HERE, 'site', f))) {
    console.error(`Missing tests/e2e/site/${f}. Run: npm run test:video`);
    process.exit(2);
  }
}

export async function setup(name, { viewport = { width: 1000, height: 700 }, locale = 'en-US' } = {}) {
  const shots = process.env.SHOTS_DIR || null;
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'cav-')), {
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chromium' }),
    headless: true,
    viewport,
    locale,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--autoplay-policy=no-user-gesture-required',
      `--lang=${locale}`,
    ],
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const extId = sw.url().split('/')[2];

  // HTTPS mocks of real sites (so site templates apply) need an https video (mixed content).
  const video = fs.readFileSync(path.join(HERE, 'site/v.webm'));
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
  const mock = (f) => fs.readFileSync(path.join(HERE, 'site/mock', f), 'utf8');
  await ctx.route(/^https:\/\/www\.instagram\.com\/reels\//, (r) => r.fulfill({ contentType: 'text/html', body: mock('instagram-reels.html') }));
  await ctx.route('https://www.instagram.com/', (r) => r.fulfill({ contentType: 'text/html', body: mock('instagram-feed.html') }));
  await ctx.route(/^https:\/\/www\.facebook\.com\/reel\//, (r) => r.fulfill({ contentType: 'text/html', body: mock('instagram-reels.html') }));
  await ctx.route(/^https:\/\/www\.youtube\.com\/watch/, (r) => r.fulfill({ contentType: 'text/html', body: mock('youtube-watch.html') }));

  let passed = 0;
  let failed = 0;
  const check = (label, cond, extra = '') => {
    console.log(`${cond ? '  ✓' : '  ✗'} ${label}${extra ? `  ${extra}` : ''}`);
    if (cond) passed++;
    else failed++;
  };
  const section = (title) => console.log(`\n${title}`);

  // Runs one of the content script's API calls in a tab (all frames, or one frame).
  const cav = async (page, op, arg, frameId = 0) => {
    const results = await sw.evaluate(async ({ url, op, arg, frameId }) => {
      const [tab] = await chrome.tabs.query({ url });
      const ops = {
        exec: (c) => globalThis.__cav?.exec(c) ?? null,
        list: () => globalThis.__cav?.list() ?? null,
        ui: (sel) => globalThis.__cav?.ui(sel) ?? null,
        docks: () => globalThis.__cav?.docks() ?? null,
        siteInfo: () => globalThis.__cav?.siteInfo() ?? null,
      };
      const target = frameId === 'all' ? { tabId: tab.id, allFrames: true } : { tabId: tab.id, frameIds: [frameId] };
      const res = await chrome.scripting.executeScript({ target, func: ops[op], args: arg === undefined ? [] : [arg] });
      return res.map((r) => ({ frameId: r.frameId, result: r.result }));
    }, { url: page.url().split('#')[0], op, arg, frameId });
    return frameId === 'all' ? results : results[0]?.result;
  };

  const ui = (page, sel) => cav(page, 'ui', sel);
  const clickUi = async (page, sel) => {
    const r = await ui(page, sel);
    if (!r || !r.w) throw new Error(`UI element not visible: ${sel}`);
    await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
    return r;
  };
  const hoverUi = async (page, sel) => {
    const r = await ui(page, sel);
    if (!r || !r.w) throw new Error(`UI element not visible: ${sel}`);
    await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2);
    return r;
  };
  const panelOpen = async (page) => ((await ui(page, '.panel'))?.w ?? 0) > 0;

  const vid = (page, sel = '#v') => page.$eval(sel, (v) => ({
    t: v.currentTime, paused: v.paused, rate: v.playbackRate, muted: v.muted,
    locked: v.hasAttribute('data-cav-time-lock'), duration: v.duration,
  }));
  const ready = (page, sel = '#v') => page.waitForFunction((s) => document.querySelector(s)?.readyState >= 1, sel);
  // Pause and park the video at a known time, so button effects are exact. The seek goes
  // through the extension: a programmatic page seek right after one of ours would look like
  // a site undoing it (and that's exactly what the anti-skip detection is for).
  const park = async (page, t, sel = '#v') => {
    await page.$eval(sel, (v) => v.pause());
    const domId = sel.startsWith('#') ? sel.slice(1) : null;
    const list = (await cav(page, 'list')) || [];
    const target = list.find((x) => x.domId === domId) ?? list[0];
    await cav(page, 'exec', { type: 'seekTo', t, id: target.id });
    await page.waitForFunction(([s, time]) => {
      const v = document.querySelector(s);
      return !v.seeking && Math.abs(v.currentTime - time) < 0.01;
    }, [sel, t]);
    await sleep(30);
  };
  const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;

  const shot = async (page, file) => { if (shots) await page.screenshot({ path: path.join(shots, file) }); };

  const setStorage = (patch) => sw.evaluate((p) => chrome.storage.sync.set(p), patch);
  const getStorage = (keys) => sw.evaluate((k) => chrome.storage.sync.get(k), keys);

  const done = async () => {
    await ctx.close();
    console.log(`\n${name}: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  };

  // Any uncaught error in a suite is a failure, not a crash with a partial report.
  process.on('unhandledRejection', async (e) => {
    console.log(`  ✗ ${name} crashed: ${e?.message ?? e}`);
    failed++;
    await done();
  });

  return {
    ctx, sw, extId, check, section, cav, ui, clickUi, hoverUi, panelOpen, vid, ready, park, near, shot,
    setStorage, getStorage, done, sleep,
  };
}
