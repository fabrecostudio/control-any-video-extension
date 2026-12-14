// Options page: language, global switches, sites list, shortcuts link — and their effect on pages.
import { setup } from './harness.mjs';

const h = await setup('Options', { viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
const { ctx, extId, check, section, cav, sleep, shot, getStorage, setStorage } = h;

const ig = await ctx.newPage();
await ig.goto('https://www.instagram.com/');
await ig.waitForFunction(() => document.getElementById('v1').currentTime > 0.5);
await sleep(1500);
const visibleBars = async () => (await cav(ig, 'docks')).filter((d) => d.shown).length;
const visibleSeeklines = async () => (await cav(ig, 'docks')).filter((d) => d.bar).length;

const opt = await ctx.newPage();
await opt.goto(`chrome-extension://${extId}/src/options.html`);
await opt.waitForSelector('#language option', { state: 'attached' });

section('Language');
check('browser in Portuguese → page in Portuguese', (await opt.textContent('[data-i18n="optLanguage"]')) === 'Idioma');
check('"Automatic" names the detected language', (await opt.locator('#language option').first().textContent()) === 'Automático (Português)');
await cav(ig, 'exec', { type: 'panel', show: true });
await sleep(300);
check('content script follows the browser too', (await cav(ig, 'ui', '[data-i18n="goTo"]'))?.text === 'Ir para');
await opt.selectOption('#language', 'en');
await sleep(400);
await cav(ig, 'exec', { type: 'panel', show: false });
check('choosing English saves it', (await getStorage({ language: 'auto' })).language === 'en');
check('options page switches to English right away', (await opt.textContent('[data-i18n="optLanguage"]')) === 'Language');
check('"Saved" confirmation shows', await opt.isVisible('#saved'));
await cav(ig, 'exec', { type: 'panel', show: true });
await sleep(300);
check('open pages switch too (panel text)', (await cav(ig, 'ui', '[data-i18n="goTo"]')).text === 'Go to');
await opt.selectOption('#language', 'es');
await sleep(400);
check('Spanish', (await opt.textContent('[data-i18n="optLanguage"]')) === 'Idioma' && (await cav(ig, 'ui', '[data-i18n="goTo"]')).text === 'Ir a');
await shot(opt, 'options-es.png');
await opt.selectOption('#language', 'auto');
await sleep(400);
check('back to automatic', (await cav(ig, 'ui', '[data-i18n="goTo"]')).text === 'Ir para');
await cav(ig, 'exec', { type: 'panel', show: false });

section('Control bar switch');
check('bar visible to start with', (await visibleBars()) === 1);
await opt.uncheck('#dockEnabled');
await sleep(800);
check('turning it off hides the bar on open pages', (await visibleBars()) === 0);
check('…but keeps the progress bar', (await visibleSeeklines()) === 1);
await opt.check('#dockEnabled');
await sleep(800);
check('turning it on brings it back', (await visibleBars()) === 1);

section('Progress bar switch');
await opt.uncheck('#seekbarEnabled');
await sleep(800);
check('turning it off hides the progress bar', (await visibleSeeklines()) === 0);
check('…and keeps the control bar', (await visibleBars()) === 1);
await opt.check('#seekbarEnabled');
await sleep(800);
check('turning it on brings it back', (await visibleSeeklines()) === 1);

section('Sites turned off from the popup');
check('empty list says so', (await opt.textContent('#sites')).trim() === 'Nenhum.');
await setStorage({ dockDisabledHosts: ['www.instagram.com', 'example.com'] });
await sleep(500);
check('list shows the sites', (await opt.locator('#sites li').count()) === 2);
check('site turned off has no bars', (await cav(ig, 'docks')).length === 0);
await opt.locator('#sites li', { hasText: 'www.instagram.com' }).locator('button').click();
await sleep(1200);
check('"Turn back on" removes it from the list', (await getStorage({ dockDisabledHosts: [] })).dockDisabledHosts.join() === 'example.com');
check('…and the bars come back on the page', (await visibleBars()) === 1);
await setStorage({ dockDisabledHosts: [] });

section('Adding a site by hand');
await opt.fill('#siteInput', 'nonsense here');
await opt.click('#addSite button');
check('invalid input shows an error', await opt.locator('#siteError').isVisible());
await opt.fill('#siteInput', 'https://WWW.Instagram.com/reels/abc');
await opt.click('#addSite button');
await sleep(1200);
check('address is cleaned up and saved', (await getStorage({ dockDisabledHosts: [] })).dockDisabledHosts.join() === 'www.instagram.com');
check('input is cleared', (await opt.inputValue('#siteInput')) === '');
check('…and the bars leave the page', (await cav(ig, 'docks')).length === 0);
await setStorage({ dockDisabledHosts: [] });
await sleep(800);

section('Moved control bars');
check('empty list says so', (await opt.textContent('#positions')).trim().startsWith('Nenhum.'));
const before = (await cav(ig, 'docks')).find((d) => d.shown);
await setStorage({ dockPositions: { 'www.instagram.com|instagram': { o: 'h', x: ['i', 0.5], y: ['b', 10] }, 'example.com|default': { o: 'v', x: ['i', 0], y: ['i', 0.5] } } });
await sleep(800);
const moved = (await cav(ig, 'docks')).find((d) => d.shown);
check('saved spot applies to open pages', moved?.place === 'custom' && moved.orient === 'h' && moved.box.y < before.box.y, JSON.stringify(moved));
check('list shows the sites', (await opt.locator('#positions li').count()) === 2);
await opt.locator('#positions li', { hasText: 'www.instagram.com' }).locator('button').click();
await sleep(1000);
check('"Restaurar" removes only that site', Object.keys((await getStorage({ dockPositions: {} })).dockPositions).join() === 'example.com|default');
check('…and the bar goes back to its automatic spot', (await cav(ig, 'docks')).find((d) => d.shown)?.place === 'right');
await setStorage({ dockPositions: {} });

section('Shortcuts');
const opened = ctx.waitForEvent('page');
await opt.click('#shortcuts');
const np = await opened;
check('button opens the browser shortcuts page', /extensions\/shortcuts/.test(np.url()), np.url());

await h.done();
