// Control bar beside each video, site templates and the thin progress bar.
import { setup, SITE } from './harness.mjs';

const h = await setup('Dock and progress bar', { viewport: { width: 1280, height: 800 } });
const { check, section, cav, clickUi, panelOpen, vid, park, near, shot, sleep, setStorage } = h;
const docks = (page) => cav(page, 'docks');

section('Instagram feed layout');
const ig = await h.ctx.newPage();
await ig.goto('https://www.instagram.com/');
await ig.waitForFunction(() => document.getElementById('v1').currentTime > 0.5);
await sleep(1500);
let ds = await docks(ig);
const v1 = await ig.locator('#v1').boundingBox();
const shown = ds.filter((d) => d.shown);
check('one bar: hidden carousel slide and off-screen post are skipped', shown.length === 1, JSON.stringify(ds.map((d) => [d.place, d.shown])));
const d1 = shown[0];
check('bar sits to the right of the post, always visible', d1?.place === 'right' && d1.box.x >= v1.x + v1.width && d1.box.x < v1.x + v1.width + 20);
await shot(ig, 'dock-instagram-feed.png');

section('Every button on the bar');
const bar = (sel) => `.dock[data-id="${d1.id}"] ${sel}`;
for (const s of [-10, -5, 5, 10]) {
  await park(ig, 60, '#v1');
  await clickUi(ig, bar(`[data-s="${s}"]`));
  await sleep(250);
  const { t } = await vid(ig, '#v1');
  check(`${s > 0 ? '+' : '−'}${Math.abs(s)}`, near(t, 60 + s), `t=${t.toFixed(2)}`);
}
await park(ig, 60, '#v1');
await clickUi(ig, bar('[data-a="toggle"]'));
await sleep(300);
check('play', !(await vid(ig, '#v1')).paused);
await clickUi(ig, bar('[data-a="toggle"]'));
await sleep(200);
check('pause', (await vid(ig, '#v1')).paused);
await clickUi(ig, bar('[data-a="more"]'));
await sleep(300);
check('"more" opens the full panel for this video', await panelOpen(ig));
await park(ig, 20, '#v1');
await clickUi(ig, '.transport [data-s="30"]');
await sleep(300);
check('…and the panel controls that same video', near((await vid(ig, '#v1')).t, 50));
await clickUi(ig, '[data-a="close"]');
await ig.mouse.move(5, 5);

section('Progress bar (Instagram)');
ds = await docks(ig);
const b1 = ds.find((d) => d.id === d1.id).bar;
check('bar along the bottom edge of the video', b1 && Math.abs(b1.y + b1.h - (v1.y + v1.height)) <= 4 && b1.w > v1.width - 30, JSON.stringify(b1));
await park(ig, 5, '#v1');
await ig.mouse.click(b1.x + b1.w * 0.5, b1.y + b1.h - 5);
await sleep(800);
let t = (await vid(ig, '#v1')).t;
check('click in the middle jumps to ~50%', t > 58 && t < 62, `t=${t.toFixed(1)}`);
await ig.mouse.move(b1.x + 10, b1.y + b1.h - 5);
await ig.mouse.down();
await ig.mouse.move(b1.x + b1.w * 0.25, b1.y + b1.h - 5, { steps: 8 });
await shot(ig, 'seekline-drag.png');
await ig.mouse.up();
await sleep(800);
t = (await vid(ig, '#v1')).t;
check('drag scrubs to ~25%', t > 28 && t < 32, `t=${t.toFixed(1)}`);

section('Covered and narrow layouts');
await ig.evaluate(() => {
  const m = document.createElement('div');
  m.setAttribute('role', 'dialog');
  m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7)';
  document.body.appendChild(m);
});
await sleep(800);
ds = await docks(ig);
check('bar and progress bar hide under a dialog', ds.every((d) => !d.shown && !d.bar));
await ig.evaluate(() => document.querySelector('[role=dialog]').remove());
await ig.setViewportSize({ width: 560, height: 800 });
await ig.evaluate(() => {
  document.querySelector('nav').style.display = 'none';
  document.querySelector('main').style.marginLeft = '0';
  document.querySelector('aside').style.display = 'none';
});
const vr = await ig.locator('#v1').boundingBox();
await ig.mouse.move(vr.x + vr.width / 2, vr.y + vr.height / 2);
await sleep(1200);
ds = await docks(ig);
check('no room outside: falls back to inside the video on hover', ds.some((d) => d.shown && d.place === 'inside'));
await ig.setViewportSize({ width: 1280, height: 800 });

section('Instagram Reels layout');
const reels = await h.ctx.newPage();
await reels.goto('https://www.instagram.com/reels/abc123/');
await reels.waitForFunction(() => document.getElementById('r1').currentTime > 0.5);
await sleep(1500);
ds = await docks(reels);
const r1 = await reels.locator('#r1').boundingBox();
check('bar on the left (Instagram’s buttons are on the right)', ds.length === 1 && ds[0].place === 'left' && ds[0].box.x + ds[0].box.w <= r1.x);
check('progress bar present', !!ds[0].bar);

section('YouTube and generic sites');
const yt = await h.ctx.newPage();
await yt.goto('https://www.youtube.com/watch?v=x');
await yt.waitForFunction(() => document.getElementById('y1').currentTime > 0.5);
await sleep(1500);
check('YouTube: no bar (native controls)', (await docks(yt)).length === 0);
const gen = await h.ctx.newPage();
await gen.goto(`${SITE}/block.html`);
await gen.waitForFunction(() => document.getElementById('v').currentTime > 0.5);
await gen.mouse.move(900, 600);
await sleep(1500);
ds = await docks(gen);
check('generic: bar hidden until hover', ds.length === 1 && !ds[0].shown && ds[0].place === 'inside');
const gv = await gen.locator('#v').boundingBox();
await gen.mouse.move(gv.x + gv.width / 2, gv.y + gv.height / 2);
await sleep(300);
ds = await docks(gen);
check('generic: bar appears inside on hover', ds[0].shown && ds[0].box.x >= gv.x && ds[0].box.x < gv.x + 30);
check('generic: no progress bar', !ds[0].bar);
const before = (await vid(gen)).t;
await clickUi(gen, `.dock[data-id="${ds[0].id}"] [data-s="10"]`);
await sleep(2000);
t = (await vid(gen)).t;
check('generic: +10 works on a page that reverts seeks', t - before > 9 && t - before < 14, `${before.toFixed(1)} → ${t.toFixed(1)}`);
await shot(gen, 'dock-generic.png');

section('Per-site switch');
await setStorage({ dockDisabledHosts: ['www.instagram.com'] });
await sleep(600);
check('turning a site off removes its bars', (await docks(ig)).length === 0);
await setStorage({ dockDisabledHosts: [] });

await h.done();
