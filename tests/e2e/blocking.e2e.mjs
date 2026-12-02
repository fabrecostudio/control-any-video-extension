// Sites that fight back: revert seeks, override the media setters, force 1x, steal keys,
// hide the video in a closed shadow root or a cross-origin iframe.
import { setup, SITE } from './harness.mjs';

const h = await setup('Blocking');
const { check, section, cav, vid, ready, near, sleep, shot } = h;

section('Page that reverts seeks and forces 1×');
const p = await h.ctx.newPage();
await p.goto(`${SITE}/block.html`);
await p.waitForFunction(() => document.getElementById('v').currentTime > 0.5);
await p.evaluate(() => { document.getElementById('v').currentTime = 60; });
await sleep(800);
check('sanity: the page undoes its own seeks', (await vid(p)).t < 5);

await cav(p, 'exec', { type: 'seekTo', t: 60 });
await sleep(2500);
let { t } = await vid(p);
check('extension seek survives the revert', t >= 59.5 && t < 66, `t=${t.toFixed(2)}`);
check('video was locked automatically', (await vid(p)).locked);
await cav(p, 'exec', { type: 'seekBy', s: -10 });
await sleep(1200);
t = (await vid(p)).t;
check('seek back 10 s', t >= 49 && t < 55, `t=${t.toFixed(2)}`);
await cav(p, 'exec', { type: 'seekText', text: '1:30' });
await sleep(1200);
t = (await vid(p)).t;
check('go to 1:30 (text)', t >= 89.5 && t < 94, `t=${t.toFixed(2)}`);
await cav(p, 'exec', { type: 'seekText', text: '25%' });
await sleep(1200);
t = (await vid(p)).t;
check('go to 25%', t >= 29.5 && t < 34, `t=${t.toFixed(2)}`);
await cav(p, 'exec', { type: 'rate', r: 2 });
await sleep(1000);
check('2× survives the page forcing 1×', (await vid(p)).rate === 2);
await cav(p, 'exec', { type: 'lock', on: false });
check('lock can be turned off', !(await vid(p)).locked);
await shot(p, 'blocking.png');

section('User seeking with the site’s own controls right after us');
const plain = await h.ctx.newPage();
await plain.goto(`${SITE}/plain.html`);
await ready(plain);
await cav(plain, 'exec', { type: 'seekTo', t: 60 });
await plain.click('#native30');
await sleep(1800);
const after = await vid(plain);
check('a user seek is respected (not treated as the site undoing ours)', near(after.t, 30, 1) && !after.locked, `t=${after.t.toFixed(2)} locked=${after.locked}`);

section('Overridden prototype setter + closed shadow root');
const p2 = await h.ctx.newPage();
await p2.goto(`${SITE}/proto.html`);
await p2.waitForFunction(() => window.__vid && window.__vid.currentTime > 0.3);
await cav(p2, 'exec', { type: 'seekTo', t: 75 });
await sleep(1500);
t = await p2.evaluate(() => window.__vid.currentTime);
check('video in a closed shadow root is found and seeked', t >= 74.5 && t < 80, `t=${t.toFixed(2)} pageSetterCalls=${await p2.evaluate(() => window.__blocked || 0)}`);

section('Cross-origin iframe');
const p3 = await h.ctx.newPage();
await p3.goto(`${SITE}/frame.html`);
await sleep(2000);
const lists = await cav(p3, 'list', undefined, 'all');
const withVid = lists.filter((r) => r.result?.length);
check('video found inside the iframe', withVid.length === 1 && withVid[0].frameId !== 0);
await cav(p3, 'exec', { type: 'seekTo', t: 40 }, withVid[0].frameId);
await sleep(2500);
const fr = p3.frames().find((f) => f.url().includes('8766'));
t = await fr.evaluate(() => document.getElementById('v').currentTime);
check('seek inside the iframe', t >= 39.5 && t < 46, `t=${t.toFixed(2)}`);

await h.done();
