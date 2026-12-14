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

section('Drag the bar anywhere');
const { getStorage } = h;
const drag = async (page, from, to) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
  await sleep(500);
};
const dockOf = async (page, id) => (await docks(page)).find((d) => d.id === id);
await ig.bringToFront();
await ig.evaluate(() => window.scrollTo(0, 0));
await sleep(800);
let cur = await dockOf(ig, d1.id);
const vbox = await ig.locator('#v1').boundingBox();
const gripSel = `.dock[data-id="${d1.id}"] .grip`;
const gripAt = async () => { const g = await h.ui(ig, gripSel); return { x: g.x + g.w / 2, y: g.y + g.h / 2 }; };
const g0 = await h.ui(ig, gripSel);
check('grip (⠿) at the top of the vertical bar', g0 && g0.w > 0 && g0.y - cur.box.y < 12, JSON.stringify(g0));
await h.hoverUi(ig, gripSel);
await sleep(300);
check('grip tooltip explains dragging', /Drag to move/.test((await h.ui(ig, '.tip'))?.text ?? ''));
const grab = await gripAt();
await park(ig, 30, '#v1');
await drag(ig, grab, { x: vbox.x - 40, y: vbox.y + 220 });
cur = await dockOf(ig, d1.id);
check('dropped on the left of the video: stays there, vertical', cur.shown && cur.place === 'custom' && cur.orient === 'v' && cur.box.x + cur.box.w <= vbox.x, JSON.stringify(cur.box));
check('dragging did not click a button', near((await vid(ig, '#v1')).t, 30));
let stored = (await getStorage({ dockPositions: {} })).dockPositions;
check('position saved for this site and layout', !!stored['www.instagram.com|instagram'], JSON.stringify(stored));
await shot(ig, 'dock-dragged-left.png');

await drag(ig, await gripAt(), { x: vbox.x + vbox.width / 2, y: vbox.y - 15 });
cur = await dockOf(ig, d1.id);
check('dropped above the video: turns horizontal', cur.shown && cur.orient === 'h' && cur.box.y + cur.box.h <= vbox.y + 1, JSON.stringify(cur.box));
const gh = await h.ui(ig, gripSel);
check('…with the grip on its left end', gh.x - cur.box.x < 12 && gh.h > gh.w, JSON.stringify(gh));
await shot(ig, 'dock-dragged-above.png');

await drag(ig, { x: cur.box.x + 20, y: cur.box.y + cur.box.h / 2 }, { x: vbox.x + 160, y: vbox.y + vbox.height - 60 });
await sleep(100);
cur = await dockOf(ig, d1.id);
check('dropped over the video: inside, shown while hovering', cur.shown && cur.inside && cur.box.y >= vbox.y && cur.box.y + cur.box.h <= vbox.y + vbox.height + 1, JSON.stringify(cur));
await ig.mouse.move(5, 5);
await sleep(1900);
check('…and hides when the mouse leaves the video', !(await dockOf(ig, d1.id)).shown);
await ig.mouse.move(vbox.x + 200, vbox.y + 200);
await sleep(300);
cur = await dockOf(ig, d1.id);
await park(ig, 60, '#v1');
await clickUi(ig, bar('[data-s="10"]'));
await sleep(250);
check('buttons still work after moving', near((await vid(ig, '#v1')).t, 70));

const gd = await gripAt();
await ig.mouse.dblclick(gd.x, gd.y);
await sleep(500);
check('double-click on the grip flips the orientation', (await dockOf(ig, d1.id)).orient === 'v');
await ig.mouse.dblclick((await gripAt()).x, (await gripAt()).y);
await sleep(500);
check('…and back to horizontal', (await dockOf(ig, d1.id)).orient === 'h');
await drag(ig, await gripAt(), { x: vbox.x - 30, y: vbox.y + 200 });
cur = await dockOf(ig, d1.id);
check('a hand-picked orientation survives dragging to the side', cur.orient === 'h' && cur.box.x + cur.box.w <= vbox.x + 1, JSON.stringify(cur.box));
await drag(ig, await gripAt(), { x: vbox.x + vbox.width / 2, y: vbox.y + 150 });
check('…and dragging back over the video', (await dockOf(ig, d1.id)).orient === 'h');
await ig.mouse.dblclick((await gripAt()).x, (await gripAt()).y);
await sleep(500);

await ig.evaluate(() => { document.querySelector('main').style.marginLeft = '345px'; });
await sleep(700);
const vb2 = await ig.locator('#v1').boundingBox();
cur = await dockOf(ig, d1.id);
check('follows the video when the layout shifts', cur.shown && cur.box.x > vb2.x && cur.box.x < vb2.x + vb2.width, `${cur.box.x} vs ${vb2.x}`);
await ig.evaluate(() => { document.querySelector('main').style.marginLeft = '245px'; });

const reels2 = await h.ctx.newPage();
await reels2.goto('https://www.instagram.com/reels/abc123/');
await reels2.waitForFunction(() => document.getElementById('r1').currentTime > 0.5);
await sleep(1500);
check('another layout on the same site keeps its own spot', (await docks(reels2))[0]?.place === 'left');
await reels2.close();

await setStorage({ dockPositions: {} });
await sleep(800);
check('reset puts the bar back in its automatic spot', (await dockOf(ig, d1.id)).place === 'right');

section('Feed with two videos on screen');
await ig.evaluate(() => scrollTo(0, 400));
await sleep(1500);
ds = await docks(ig);
check('only one video has a bar', ds.filter((d) => d.shown).length === 1 && ds.filter((d) => d.bar).length <= 1, JSON.stringify(ds.map((d) => [d.shown, !!d.bar])));
await ig.evaluate(() => scrollTo(0, 0));
await sleep(1500);

section('Facebook Reels');
const fb = await h.ctx.newPage();
await fb.goto('https://www.facebook.com/reel/1');
await fb.waitForFunction(() => document.getElementById('r1').currentTime > 0.5);
await sleep(1500);
ds = await docks(fb);
check('has the control bar', ds.filter((d) => d.shown).length === 1);
check('no extra progress bar (Facebook already has one)', ds.every((d) => !d.bar));
await fb.close();

section('Per-site switch');
await setStorage({ dockDisabledHosts: ['www.instagram.com'] });
await sleep(600);
check('turning a site off removes its bars', (await docks(ig)).length === 0);
check('turning a site off also covers subdomains', (await setStorage({ dockDisabledHosts: ['instagram.com'] }), await sleep(600), (await docks(ig)).length === 0));
await setStorage({ dockDisabledHosts: [] });

await h.done();
