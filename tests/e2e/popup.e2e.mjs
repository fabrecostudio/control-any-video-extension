// Toolbar popup: every control, video picker, per-site switch, links, empty and restricted pages.
import { setup, SITE } from './harness.mjs';

const h = await setup('Popup');
const { ctx, extId, check, section, cav, panelOpen, vid, ready, park, near, shot, sleep, getStorage, setStorage } = h;

// The popup acts on "the active tab"; in tests we point it at a specific tab instead.
async function openPopup(targetUrl) {
  const pop = await ctx.newPage();
  await pop.addInitScript((u) => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = async () => {
      if (u) return query({ url: u });
      // Restricted pages expose no URL to us: take the newest tab that isn't ours.
      const tabs = (await query({})).filter((t) => !t.url?.startsWith('chrome-extension://'));
      return [tabs.sort((a, b) => b.id - a.id)[0]];
    };
  }, targetUrl);
  await pop.goto(`chrome-extension://${extId}/src/popup.html`);
  return pop;
}
const settle = (pop) => pop.waitForSelector('#main:not([hidden])', { timeout: 5000 });

const page = await ctx.newPage();
await page.goto(`${SITE}/plain.html`);
await ready(page);
await park(page, 60);
const pop = await openPopup(`${SITE}/plain.html`);
await settle(pop);
await shot(pop, 'popup.png');

section('Seek buttons');
for (const s of [-30, -10, -5, 5, 10, 30]) {
  await park(page, 60);
  await pop.click(`[data-seek="${s}"]`);
  await sleep(250);
  const { t } = await vid(page);
  check(`${s > 0 ? '+' : '−'}${Math.abs(s)}`, near(t, 60 + s), `t=${t.toFixed(2)}`);
}
await park(page, 60);
await pop.click('#play');
await sleep(300);
check('play', !(await vid(page)).paused);
await pop.click('#play');
await sleep(300);
check('pause', (await vid(page)).paused);

section('Progress bar');
const sb = await pop.locator('#scrub').boundingBox();
await pop.mouse.click(sb.x + sb.width * 0.75, sb.y + sb.height / 2);
await sleep(500);
const t75 = (await vid(page)).t;
check('click at 75% of the bar', t75 > 86 && t75 < 94, `t=${t75.toFixed(1)}`);

section('Go to');
await park(page, 10);
await pop.fill('#goM', '1');
await pop.fill('#goS', '10');
await pop.press('#goS', 'Enter');
await sleep(400);
check('1 min 10 sec + Enter', near((await vid(page)).t, 70));
await park(page, 10);
await pop.click('#goM');
await pop.keyboard.type('0045');
await pop.click('#goForm button[type=submit]');
await sleep(400);
check('typing 0045 auto-advances min → sec, "Go" goes to 0:45', near((await vid(page)).t, 45));
await park(page, 10);
await pop.fill('#goM', '0');
await pop.fill('#goS', '75');
await pop.press('#goS', 'Enter');
await sleep(400);
check('75 seconds rejected and marked', near((await vid(page)).t, 10) && (await pop.getAttribute('#goS', 'class'))?.includes('bad'));

section('Speed');
for (const r of [0.5, 1, 1.25, 1.5, 2, 3]) {
  await pop.click(`[data-rate="${r}"]`);
  await sleep(500);
  const { rate } = await vid(page);
  check(`${r}×`, rate === r, `rate=${rate}`);
}
await pop.click('[data-rate="1"]');

section('Lock and panel');
await pop.check('#lock');
await sleep(200);
check('"stop the site from undoing skips" locks the video', (await vid(page)).locked);
await pop.uncheck('#lock');
await sleep(200);
check('…and unlocks it', !(await vid(page)).locked);
await pop.click('#panel').catch(() => {});
await sleep(400);
check('"open panel on the page" opens the panel', await panelOpen(page));
await cav(page, 'exec', { type: 'panel', show: false });

section('Per-site switch and layout');
const pop2 = pop.isClosed() ? await openPopup(`${SITE}/plain.html`) : pop;
await settle(pop2);
await pop2.waitForSelector('.site:not([hidden])');
check('layout label', (await pop2.textContent('#layout')) === 'Layout: Default');
await pop2.uncheck('#dock');
await sleep(200);
check('unchecking turns the bar off for this site', (await getStorage({ dockDisabledHosts: [] })).dockDisabledHosts.includes('127.0.0.1'));
await pop2.check('#dock');
await sleep(200);
check('checking turns it back on', !(await getStorage({ dockDisabledHosts: [] })).dockDisabledHosts.includes('127.0.0.1'));
check('drag hint shown', await pop2.isVisible('#dragHint'));
check('no reset link while the bar is in its automatic spot', !(await pop2.isVisible('#resetPos')));
await setStorage({ dockPositions: { '127.0.0.1|default': { o: 'v', x: ['i', 0], y: ['i', 0.5] }, 'other.test|default': { o: 'v', x: ['b', 8], y: ['i', 0] } } });
const pop3 = await openPopup(`${SITE}/plain.html`);
await pop3.waitForSelector('#resetPos:not([hidden])');
await pop3.click('#resetPos');
await sleep(300);
check('reset link clears only this site', Object.keys((await getStorage({ dockPositions: {} })).dockPositions).join() === 'other.test|default');
check('…and hides itself', !(await pop3.isVisible('#resetPos')));
await setStorage({ dockPositions: {} });

section('Links');
let opened = ctx.waitForEvent('page');
await pop2.click('#settings');
let np = await opened;
await np.waitForLoadState();
check('settings icon opens the options page', np.url().endsWith('/src/options.html'), np.url());
await np.close();
opened = ctx.waitForEvent('page');
await pop2.click('#shortcuts');
np = await opened;
check('"Edit" opens the browser shortcuts page', /extensions\/shortcuts/.test(np.url()), np.url());
await np.close().catch(() => {});

section('Tooltip');
await pop2.hover('[data-seek="10"]');
await sleep(200);
check('tooltip shows within 200 ms', await pop2.isVisible('.tip.show'), await pop2.textContent('.tip'));

section('Picking one of several videos');
const two = await ctx.newPage();
await two.goto(`${SITE}/two.html`);
await ready(two, '#a');
await ready(two, '#b');
await park(two, 20, '#a');
await park(two, 20, '#b');
const popTwo = await openPopup(`${SITE}/two.html`);
await settle(popTwo);
check('video picker shows both videos', (await popTwo.locator('#videos option').count()) === 2 && await popTwo.isVisible('#videos'));
const values = await popTwo.locator('#videos option').evaluateAll((os) => os.map((o) => o.value));
await popTwo.selectOption('#videos', values[1]);
await sleep(300);
await popTwo.click('[data-seek="10"]');
await sleep(300);
const a = (await vid(two, '#a')).t;
const b = (await vid(two, '#b')).t;
check('buttons act on the picked video only', (near(a, 30) && near(b, 20)) || (near(a, 20) && near(b, 30)), `a=${a.toFixed(1)} b=${b.toFixed(1)}`);

section('Empty and restricted pages');
const nv = await ctx.newPage();
await nv.goto(`${SITE}/novideo.html`);
const popNv = await openPopup(`${SITE}/novideo.html`);
await popNv.waitForSelector('#empty:not([hidden])');
check('page without video', (await popNv.textContent('#empty')) === 'No video found on this page.');
const restricted = await ctx.newPage();
await restricted.goto('chrome://version');
const popR = await openPopup(null);
await popR.waitForSelector('#empty:not([hidden])');
check('chrome:// page', /doesn't allow extensions/.test(await popR.textContent('#empty')), await popR.textContent('#empty'));

section('Language');
await setStorage({ language: 'pt' });
const popPt = await openPopup(`${SITE}/plain.html`);
await settle(popPt);
check('Portuguese', (await popPt.textContent('[data-i18n="goTo"]')) === 'Ir para' && (await popPt.textContent('[data-i18n="openPanel"]')) === 'Abrir painel na página');
await shot(popPt, 'popup-pt.png');
await setStorage({ language: 'es' });
const popEs = await openPopup(`${SITE}/plain.html`);
await settle(popEs);
check('Spanish', (await popEs.textContent('[data-i18n="goTo"]')) === 'Ir a' && (await popEs.textContent('[data-i18n="speed"]')) === 'Velocidad');
await setStorage({ language: 'auto' });

await h.done();
