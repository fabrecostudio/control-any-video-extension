// In-page panel: every button, "Go to", speed menu, keyboard, tooltips, swap and close.
import { setup, SITE } from './harness.mjs';

const h = await setup('Panel');
const { check, section, cav, ui, clickUi, hoverUi, panelOpen, vid, ready, park, near, shot, sleep } = h;

const page = await h.ctx.newPage();
await page.goto(`${SITE}/plain.html`);
await ready(page);
await park(page, 60);

section('Open');
await cav(page, 'exec', { type: 'panel', show: true });
await sleep(300);
check('panel opens', await panelOpen(page));
await shot(page, 'panel.png');

section('Transport buttons');
for (const s of [-30, -10, -5, 5, 10, 30]) {
  await park(page, 60);
  await clickUi(page, `.transport [data-s="${s}"]`);
  await sleep(250);
  const { t } = await vid(page);
  check(`${s > 0 ? '+' : '−'}${Math.abs(s)} button`, near(t, 60 + s), `t=${t.toFixed(2)}`);
}
for (const [d, label] of [[-1, 'previous frame'], [1, 'next frame']]) {
  await park(page, 60);
  await clickUi(page, `.transport [data-a="frame"][data-d="${d}"]`);
  await sleep(250);
  const { t, paused } = await vid(page);
  check(`${label} button`, near(t, 60 + d / 30, 0.01) && paused, `t=${t.toFixed(3)}`);
}
await park(page, 60);
await clickUi(page, '.transport [data-a="toggle"]');
await sleep(300);
check('play button starts playback', !(await vid(page)).paused);
await clickUi(page, '.transport [data-a="toggle"]');
await sleep(200);
check('play button pauses again', (await vid(page)).paused);

section('Progress bar (panel)');
const scrub = await ui(page, '.scrub');
await page.mouse.click(scrub.x + scrub.w * 0.25, scrub.y + scrub.h / 2);
await sleep(500);
let { t } = await vid(page);
check('click on the panel bar jumps to ~25%', t > 27 && t < 33, `t=${t.toFixed(1)}`);

section('Go to (min / sec)');
// Clicking a box selects its content, so typing replaces it.
const fill = async (u, text) => {
  await clickUi(page, `.go [data-u="${u}"]`);
  await page.keyboard.press('ControlOrMeta+A');
  if (text) await page.keyboard.type(text);
  else await page.keyboard.press('Backspace');
};
const typeGo = async (m, s) => { await fill('m', m); await fill('s', s); };
const goState = async () => `min="${(await ui(page, '.go [data-u="m"]')).value}" sec="${(await ui(page, '.go [data-u="s"]')).value}" t=${(await vid(page)).t.toFixed(2)}`;
await park(page, 10);
await typeGo('01', '10');
await page.keyboard.press('Enter');
await sleep(400);
check('typing 01 min 10 sec + Enter goes to 1:10', near((await vid(page)).t, 70));
await park(page, 10);
await typeGo('00', '45');
await clickUi(page, '.goBtn');
await sleep(400);
check('"Go" button goes to 0:45', near((await vid(page)).t, 45), await goState());
await park(page, 10);
await typeGo('00', '75');
await page.keyboard.press('Enter');
await sleep(400);
check('75 seconds is rejected (video stays put)', near((await vid(page)).t, 10), await goState());
check('the seconds box is marked invalid', /bad/.test((await ui(page, '.go [data-u="s"]')).cls));
await park(page, 10);
await typeGo('', '');
await page.keyboard.press('Enter');
await sleep(400);
check('empty boxes do nothing', near((await vid(page)).t, 10), await goState());
check('hours box hidden for a 2-minute video', (await ui(page, '.go .fh')).w === 0);

section('Speed menu');
await clickUi(page, '[data-a="speedMenu"]');
await sleep(150);
check('menu opens', (await ui(page, '.menu')).w > 0);
await shot(page, 'panel-speed-menu.png');
let speedsOk = true;
for (const r of [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4]) {
  if ((await ui(page, '.menu')).w === 0) await clickUi(page, '[data-a="speedMenu"]');
  await clickUi(page, `.menu [data-r="${r}"]`);
  await sleep(500);
  const { rate } = await vid(page);
  if (rate !== r) { speedsOk = false; console.log(`    speed ${r} -> ${rate}`); }
}
check('each of the 12 speeds applies in one click', speedsOk);
check('menu closes after choosing', (await ui(page, '.menu')).w === 0);
check('label shows the current speed', (await ui(page, '[data-a="speedMenu"]')).text.startsWith('4×'));
await clickUi(page, '[data-a="speedMenu"]');
await page.keyboard.press('Escape');
await sleep(100);
check('Esc closes the menu but keeps the panel', (await ui(page, '.menu')).w === 0 && (await panelOpen(page)));
await cav(page, 'exec', { type: 'rate', r: 1 });

section('Lock, picture-in-picture');
await clickUi(page, '[data-a="lock"]');
await sleep(150);
check('lock button turns the lock on', (await vid(page)).locked);
await clickUi(page, '[data-a="lock"]');
await sleep(150);
check('lock button turns it off', !(await vid(page)).locked);
await clickUi(page, '[data-a="pip"]');
await sleep(800);
const pip = await page.evaluate(() => !!document.pictureInPictureElement);
const pipToast = (await ui(page, '.toast')).text;
check('picture-in-picture button works (or explains why not)', pip || /picture/i.test(pipToast), pip ? 'entered PiP' : `toast: "${pipToast}"`);
if (pip) await page.evaluate(() => document.exitPictureInPicture());

section('Keyboard while the panel has focus');
await park(page, 60);
await clickUi(page, '.transport [data-a="toggle"]');
await clickUi(page, '.transport [data-a="toggle"]');
await park(page, 60);
const keysBefore = await page.evaluate(() => window.__keys);
const keyCases = [
  ['ArrowRight', 65], ['ArrowLeft', 60], ['Shift+ArrowRight', 61], ['Shift+ArrowLeft', 60],
  ['l', 70], ['j', 60], ['.', 60 + 1 / 30], [',', 60],
];
for (const [key, expected] of keyCases) {
  await page.keyboard.press(key);
  await sleep(250);
  const cur = (await vid(page)).t;
  check(`key ${key}`, near(cur, expected, 0.02), `t=${cur.toFixed(3)}`);
}
await page.keyboard.press('k');
await sleep(250);
check('key k plays', !(await vid(page)).paused);
await page.keyboard.press(' ');
await sleep(250);
check('key Space pauses', (await vid(page)).paused);
await page.keyboard.press('>');
await sleep(500);
check('key > speeds up', (await vid(page)).rate === 1.25);
await page.keyboard.press('<');
await sleep(500);
check('key < slows down', (await vid(page)).rate === 1);
await page.keyboard.press('m');
await sleep(100);
check('key m toggles mute', !(await vid(page)).muted);
await page.keyboard.press('m');
check('page never saw the keys typed in the panel', (await page.evaluate(() => window.__keys)) === keysBefore);

section('Tooltips');
await page.mouse.move(5, 650);
await sleep(200);
await hoverUi(page, '.transport [data-s="10"]');
await sleep(200);
const tip = await ui(page, '.tip');
check('tooltip shows within 200 ms', tip.w > 0 && /10/.test(tip.text), `"${tip.text}"`);
await shot(page, 'panel-tooltip.png');

section('Close');
await clickUi(page, '[data-a="close"]');
await sleep(150);
check('close button hides the panel', !(await panelOpen(page)));
await cav(page, 'exec', { type: 'panel', show: true });
await sleep(200);
await clickUi(page, '.transport [data-a="toggle"]');
await clickUi(page, '.transport [data-a="toggle"]');
await page.keyboard.press('Escape');
await sleep(150);
check('Esc closes the panel', !(await panelOpen(page)));

section('Hours box (video longer than 1 h)');
const long = await h.ctx.newPage();
await long.goto(`${SITE}/long.html`);
await ready(long);
await park(long, 5);
await cav(long, 'exec', { type: 'panel', show: true });
await sleep(300);
check('hours box visible', (await ui(long, '.go .fh')).w > 0);
await clickUi(long, '.go [data-u="h"]');
await long.keyboard.type('010130');
await long.keyboard.press('Enter');
await sleep(800);
check('1 h 01 min 30 sec goes to 3690 s', near((await vid(long)).t, 3690, 0.5), `t=${(await vid(long)).t.toFixed(1)}`);

section('Swap between videos');
const two = await h.ctx.newPage();
await two.goto(`${SITE}/two.html`);
await ready(two, '#a');
await ready(two, '#b');
await park(two, 20, '#a');
await park(two, 20, '#b');
const [, idB] = (await cav(two, 'list', undefined, 0)).map((x) => x.id).sort();
await cav(two, 'exec', { type: 'panel', show: true });
await sleep(300);
await clickUi(two, '[data-a="next"]');
await sleep(300);
await clickUi(two, '.transport [data-s="10"]');
await sleep(300);
const a = (await vid(two, '#a')).t;
const b = (await vid(two, '#b')).t;
check('after swap, buttons control the other video', (near(a, 30) && near(b, 20)) || (near(a, 20) && near(b, 30)), `a=${a.toFixed(1)} b=${b.toFixed(1)} (id ${idB})`);
await clickUi(two, '[data-a="next"]');
await sleep(300);
await park(two, 20, '#a');
await park(two, 20, '#b');
await clickUi(two, '.transport [data-s="10"]');
await sleep(300);
const a2 = (await vid(two, '#a')).t;
const b2 = (await vid(two, '#b')).t;
check('swapping again goes back to the first video', (near(a2, 30) !== near(a, 30)) && (near(b2, 30) !== near(b, 30)), `a=${a2.toFixed(1)} b=${b2.toFixed(1)}`);

await h.done();
