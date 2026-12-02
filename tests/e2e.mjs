import { chromium } from 'playwright';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './server.mjs';
const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.argv[2];
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'cav-')), {
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chromium' }), headless: true, viewport: { width: 1000, height: 700 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--autoplay-policy=no-user-gesture-required'],
});
let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fail = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!cond) fail++; };

async function run(page, mode, arg) {
  return sw.evaluate(async ({ url, mode, arg }) => {
    const [tab] = await chrome.tabs.query({ url });
    const funcs = {
      ui: (sel) => globalThis.__cav?.ui(sel) ?? null,
      exec: (c) => globalThis.__cav?.summary().count ? globalThis.__cav.exec(c) : null,
      list: () => globalThis.__cav?.list() ?? null,
      parse: (xs) => xs.map(x => globalThis.__cav.parseTime(x)),
    };
    const res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: funcs[mode], args: arg === undefined ? [] : [arg] });
    return res.map(r => ({ frameId: r.frameId, result: r.result }));
  }, { url: page.url(), mode, arg });
}
const execBest = (page, cmd) => run(page, 'exec', cmd);

// ---- block.html
const p = await ctx.newPage();
p.on('console', m => m.type() === 'error' && console.log('console:', m.text()));
await p.goto('http://127.0.0.1:8765/block.html');
await p.waitForFunction(() => document.getElementById('v').currentTime > 0.5);
await p.evaluate(() => { const v = document.getElementById('v'); v.currentTime = 60; });
await sleep(800);
check('page own seek is reverted (sanity)', await p.evaluate(() => document.getElementById('v').currentTime) < 5);

await execBest(p, { type: 'seekTo', t: 60 });
await sleep(2500);
let t = await p.evaluate(() => document.getElementById('v').currentTime);
check('extension seek survives anti-skip revert', t >= 59.5 && t < 66, `t=${t.toFixed(2)}`);
check('lock attribute set', await p.evaluate(() => document.getElementById('v').hasAttribute('data-cav-time-lock')));

await execBest(p, { type: 'seekBy', s: -10 });
await sleep(1200);
t = await p.evaluate(() => document.getElementById('v').currentTime);
check('seekBy -10', t >= 49 && t < 55, `t=${t.toFixed(2)}`);

await execBest(p, { type: 'seekText', text: '1:30' });
await sleep(1200);
t = await p.evaluate(() => document.getElementById('v').currentTime);
check('seekText 1:30', t >= 89.5 && t < 94, `t=${t.toFixed(2)}`);

await execBest(p, { type: 'seekText', text: '25%' });
await sleep(1200);
t = await p.evaluate(() => document.getElementById('v').currentTime);
check('seekText 25%', t >= 29.5 && t < 34, `t=${t.toFixed(2)}`);

await execBest(p, { type: 'rate', r: 2 });
await sleep(1000);
check('rate 2x forced', await p.evaluate(() => document.getElementById('v').playbackRate) === 2);

await execBest(p, { type: 'toggle' });
await sleep(300);
check('pause', await p.evaluate(() => document.getElementById('v').paused));

// panel + keyboard isolation
await execBest(p, { type: 'panel', show: true });
await sleep(400);
if (shots) await p.screenshot({ path: `${shots}/panel-block.png` });
const box = await p.evaluate(() => { const h = document.querySelector('cav-overlay'); return !!h; });
check('panel host present', box);
const keysBefore = await p.evaluate(() => window.__keysSeen || 0);
// click into time input inside closed shadow root via coordinates: use keyboard focus via Tab instead
const vbox = await p.locator('#v').boundingBox();
const minBox = (await run(p, 'ui', '.go [data-u="m"]')).find((r) => r.frameId === 0).result;
await p.mouse.click(minBox.x + minBox.w / 2, minBox.y + minBox.h / 2);
await p.keyboard.type('0045'); // 00 min, auto-advances, 45 seg
await p.keyboard.press('Enter');
await sleep(1200);
t = await p.evaluate(() => document.getElementById('v').currentTime);
const keysAfter = await p.evaluate(() => window.__keysSeen || 0);
check('typing in panel seeks and page sees no keys', t >= 44.5 && t < 50 && keysAfter === keysBefore, `t=${t.toFixed(2)} pageKeys=${keysAfter - keysBefore}`);

const rateBtn = (await run(p, 'ui', '[data-a="speedMenu"]')).find((r) => r.frameId === 0).result;
await p.mouse.click(rateBtn.x + rateBtn.w / 2, rateBtn.y + rateBtn.h / 2);
await sleep(200);
const opt = (await run(p, 'ui', '.menu [data-r="1.5"]')).find((r) => r.frameId === 0).result;
check('speed menu opens with all speeds', opt && opt.w > 0, JSON.stringify(opt));
await p.mouse.move(opt.x + opt.w / 2, opt.y + opt.h / 2);
if (shots) await p.screenshot({ path: `${shots}/panel-speed-menu.png` });
await p.mouse.click(opt.x + opt.w / 2, opt.y + opt.h / 2);
await sleep(700);
check('speed menu sets 1.5x in one click', await p.evaluate(() => document.getElementById('v').playbackRate) === 1.5);
const back5 = (await run(p, 'ui', '.transport [data-s="-5"]')).find((r) => r.frameId === 0).result;
await p.mouse.move(back5.x + back5.w / 2, back5.y + back5.h / 2);
await sleep(250);
const tip = (await run(p, 'ui', '.tip')).find((r) => r.frameId === 0).result;
check('tooltip appears within 250ms', tip.w > 0 && /5/.test(tip.text), JSON.stringify(tip.text));
if (shots) await p.screenshot({ path: `${shots}/panel-tooltip.png` });

// ---- proto.html (closed shadow + overridden setter)
const p2 = await ctx.newPage();
await p2.goto('http://127.0.0.1:8765/proto.html');
await p2.waitForFunction(() => window.__vid && window.__vid.currentTime > 0.3);
await execBest(p2, { type: 'seekTo', t: 75 });
await sleep(1500);
t = await p2.evaluate(() => window.__vid.currentTime);
check('closed shadow + overridden prototype setter', t >= 74.5 && t < 80, `t=${t.toFixed(2)} pageSetterCalls=${await p2.evaluate(() => window.__blocked || 0)}`);

// ---- cross-origin iframe
const p3 = await ctx.newPage();
await p3.goto('http://127.0.0.1:8765/frame.html');
await sleep(2000);
const lists = await run(p3, 'list');
const withVid = lists.filter(r => r.result?.length);
check('video found in cross-origin iframe', withVid.length === 1 && withVid[0].frameId !== 0, JSON.stringify(withVid.map(r => r.frameId)));
await execBest(p3, { type: 'seekTo', t: 40 });
await sleep(2500);
const fr = p3.frames().find(f => f.url().includes('8766'));
t = await fr.evaluate(() => document.getElementById('v').currentTime);
check('seek inside cross-origin iframe', t >= 39.5 && t < 46, `t=${t.toFixed(2)}`);

// parser
const parsed = await run(p, 'parse', ['83', '1:23', '1:02:03', '1h2m3s', '90s', '2min', '50%', 'abc', '1:2:3:4']);
console.log('parse:', JSON.stringify(parsed.find(r=>r.frameId===0).result));

await ctx.close();
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
