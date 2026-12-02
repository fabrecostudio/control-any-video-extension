// Keyboard shortcuts (chrome.commands).
//
// Headless Chromium doesn't route synthetic key presses through the browser's accelerator
// handling, so Alt+Shift+… can't be "pressed" here. Instead this suite checks the declared
// key bindings and runs the exact handler chrome.commands calls, on real pages.
import { setup, SITE } from './harness.mjs';

const h = await setup('Shortcuts');
const { ctx, sw, check, section, cav, panelOpen, vid, ready, park, near, sleep } = h;

const run = (command, url) => sw.evaluate(async ({ command, url }) => {
  const [tab] = await chrome.tabs.query({ url });
  await globalThis.__cavRunCommand(command, tab);
}, { command, url });

section('Declared keys');
const commands = await sw.evaluate(() => chrome.runtime.getManifest().commands);
const expected = { 'toggle-panel': 'Alt+Shift+V', 'seek-back': 'Alt+Shift+J', 'play-pause': 'Alt+Shift+K', 'seek-forward': 'Alt+Shift+L' };
for (const [name, key] of Object.entries(expected)) check(`${name} = ${key}`, commands[name]?.suggested_key?.default === key);
check('speed-up and speed-down exist (no default key)', !!commands['speed-up'] && !!commands['speed-down']);
const registered = await sw.evaluate(() => chrome.commands.getAll());
check('all six are registered with the browser', registered.length >= 6, registered.map((c) => `${c.name}:${c.shortcut || '-'}`).join(' '));

section('Each command on a page');
const page = await ctx.newPage();
await page.goto(`${SITE}/plain.html`);
await ready(page);
const url = page.url();
await park(page, 60);
await run('seek-forward', url);
await sleep(300);
check('Alt+Shift+L → +10 s', near((await vid(page)).t, 70));
await run('seek-back', url);
await sleep(300);
check('Alt+Shift+J → −10 s', near((await vid(page)).t, 60));
await run('play-pause', url);
await sleep(300);
check('Alt+Shift+K → play', !(await vid(page)).paused);
await run('play-pause', url);
await sleep(300);
check('Alt+Shift+K → pause', (await vid(page)).paused);
await run('speed-up', url);
await sleep(500);
check('speed-up → 1.25×', (await vid(page)).rate === 1.25);
await run('speed-down', url);
await sleep(500);
check('speed-down → 1×', (await vid(page)).rate === 1);
await run('toggle-panel', url);
await sleep(300);
check('Alt+Shift+V → panel opens', await panelOpen(page));
await run('toggle-panel', url);
await sleep(300);
check('Alt+Shift+V again → panel closes', !(await panelOpen(page)));

section('Targets the right frame');
const fp = await ctx.newPage();
await fp.goto(`${SITE}/frame.html`);
await sleep(2000);
const fr = fp.frames().find((f) => f.url().includes('8766'));
const before = await fr.evaluate(() => document.getElementById('v').currentTime);
await run('seek-forward', fp.url());
await sleep(2000);
const after = await fr.evaluate(() => document.getElementById('v').currentTime);
check('command reaches the video inside a cross-origin iframe', after - before > 9, `${before.toFixed(1)} → ${after.toFixed(1)}`);

section('Restricted page');
const r = await ctx.newPage();
await r.goto('chrome://version');
let threw = false;
try {
  await sw.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.sort((a, b) => b.id - a.id)[0];
    await globalThis.__cavRunCommand('seek-forward', tab);
  });
} catch { threw = true; }
check('a shortcut on chrome:// fails quietly', !threw);

section('Real key press (informational)');
await page.bringToFront();
await park(page, 60);
await page.keyboard.press('Alt+Shift+L');
await sleep(500);
const moved = !near((await vid(page)).t, 60);
console.log(`  · synthetic Alt+Shift+L ${moved ? 'reached' : 'did not reach'} chrome.commands in headless (expected: did not)`);
void cav;

await h.done();
