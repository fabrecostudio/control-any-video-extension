import { chromium } from 'playwright';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './server.mjs';
const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'cav-')), {
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chromium' }), headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--autoplay-policy=no-user-gesture-required'],
});
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const extId = sw.url().split('/')[2];
const page = await ctx.newPage();
await page.goto('http://127.0.0.1:8765/block.html');
await page.waitForFunction(() => document.getElementById('v').currentTime > 0.5);
const popup = await ctx.newPage();
popup.on('pageerror', (e) => console.log('pageerror', e.message));
await popup.addInitScript(() => {
  const q = chrome.tabs.query.bind(chrome.tabs);
  chrome.tabs.query = () => q({ url: 'http://127.0.0.1:8765/block.html' });
});
await popup.goto(`chrome-extension://${extId}/src/popup.html`);
await popup.waitForSelector('#main:not([hidden])', { timeout: 5000 });
await popup.click('[data-seek="30"]');
await popup.fill('#goM', '1');
await popup.fill('#goS', '10');
await popup.click('#goForm button');
await new Promise((r) => setTimeout(r, 2000));
const t = await page.evaluate(() => document.getElementById('v').currentTime);
const shown = await popup.textContent('#cur');
if (process.argv[2]) await popup.screenshot({ path: process.argv[2] });
console.log(t >= 69.5 && t < 76 ? 'PASS' : 'FAIL', `popup seek t=${t.toFixed(2)} popupShows=${shown}`);
const opts = await ctx.newPage();
await opts.goto(`chrome-extension://${extId}/src/options.html`);
await opts.selectOption('#language', 'pt');
await new Promise((r) => setTimeout(r, 400));
const ptTitle = await opts.textContent('[data-i18n="optLanguage"]');
if (process.argv[2]) await opts.screenshot({ path: process.argv[2].replace(/\.png$/, '-options.png') });
await popup.reload();
await popup.waitForSelector('#main:not([hidden])', { timeout: 5000 });
const ptGo = await popup.textContent('[data-i18n="goTo"]');
if (process.argv[2]) await popup.screenshot({ path: process.argv[2].replace(/\.png$/, '-pt.png') });
const langOk = ptTitle === 'Idioma' && ptGo === 'Ir para';
console.log(langOk ? 'PASS' : 'FAIL', `options language switch -> options "${ptTitle}", popup "${ptGo}"`);
await ctx.close();
process.exit(t >= 69.5 && t < 76 && langOk ? 0 : 1);
