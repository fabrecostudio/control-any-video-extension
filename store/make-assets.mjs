// Generates the Chrome Web Store / Edge Add-ons images from the real extension UI.
// Usage: npm run store:assets   (writes to store/assets/)
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(HERE, '..');
const SITE = path.join(HERE, 'site');
const OUT = path.join(HERE, 'assets');
const RAW = path.join(OUT, 'raw');
const PORT = 8799;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launchOpts = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chromium' };

for (const f of ['portrait.webm', 'landscape.webm']) {
  if (!fs.existsSync(path.join(SITE, f))) {
    console.error(`Missing store/site/${f}. Run: npm run store:video`);
    process.exit(2);
  }
}
fs.mkdirSync(RAW, { recursive: true });

const COPY = {
  en: {
    shots: [
      ['Controls beside every video', '−10, −5, play, +5 and +10 right next to the post, even on Instagram.'],
      ['A progress bar where there is none', 'Click or drag to move through Reels and stories.'],
      ['Jump to the exact second', 'Type minutes and seconds and pick any speed from 0.25× to 4×.'],
      ['Everything one click away', 'Pick a video, skip, change speed or open the full panel from the toolbar.'],
      ['Your language. Your data stays yours.', 'English, Português and Español. No tracking, no accounts, open source.'],
    ],
    tagline: 'Skip, rewind and seek any video, on any site.',
    badges: ['Open source', 'No data collected', 'No accounts'],
  },
  pt_BR: {
    shots: [
      ['Controles ao lado de cada vídeo', '−10, −5, play, +5 e +10 ao lado do post, até no Instagram.'],
      ['Barra de progresso onde não tem', 'Clique ou arraste para navegar em Reels e stories.'],
      ['Pule para o segundo exato', 'Digite minutos e segundos e escolha qualquer velocidade de 0,25× a 4×.'],
      ['Tudo a um clique', 'Escolha o vídeo, avance, mude a velocidade ou abra o painel pela barra do navegador.'],
      ['No seu idioma. Seus dados são seus.', 'Inglês, português e espanhol. Sem rastreamento, sem conta, código aberto.'],
    ],
    tagline: 'Avance, volte e pule em qualquer vídeo, em qualquer site.',
    badges: ['Código aberto', 'Não coleta dados', 'Sem conta'],
  },
};
const UI_LANG = { en: 'en', pt_BR: 'pt' };

// ---------------------------------------------------------------- local server for the demo pages

const types = { '.html': 'text/html; charset=utf-8', '.webm': 'video/webm', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const f = path.join(SITE, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(SITE) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  serveFile(f, req.headers.range, (status, headers, stream) => { res.writeHead(status, headers); stream.pipe(res); });
}).listen(PORT);

function serveFile(f, range, send) {
  const size = fs.statSync(f).size;
  const type = types[path.extname(f)] || 'application/octet-stream';
  const m = /bytes=(\d*)-(\d*)/.exec(range || '');
  if (!m) return send(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' }, fs.createReadStream(f));
  const s = +m[1] || 0;
  const e = m[2] ? +m[2] : size - 1;
  send(206, { 'Content-Type': type, 'Content-Range': `bytes ${s}-${e}/${size}`, 'Content-Length': e - s + 1, 'Accept-Ranges': 'bytes' }, fs.createReadStream(f, { start: s, end: e }));
}

// ---------------------------------------------------------------- browser with the extension

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'cav-store-')), {
  ...launchOpts,
  headless: true,
  viewport: { width: 1400, height: 680 },
  deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--autoplay-policy=no-user-gesture-required'],
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
const extId = sw.url().split('/')[2];

const video = fs.readFileSync(path.join(SITE, 'portrait.webm'));
await ctx.route('https://cdn.cav.test/portrait.webm', (r) => {
  const m = /bytes=(\d*)-(\d*)/.exec(r.request().headers().range || '');
  const s = m ? +m[1] || 0 : 0;
  const e = m && m[2] ? +m[2] : video.length - 1;
  r.fulfill({
    status: m ? 206 : 200,
    headers: { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${s}-${e}/${video.length}` } : {}) },
    body: video.subarray(s, e + 1),
  });
});
// Real hostnames so the extension applies its per-site layouts.
await ctx.route('https://www.instagram.com/', (r) => r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(SITE, 'feed.html')) }));
await ctx.route(/^https:\/\/www\.instagram\.com\/reels\//, (r) => r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(SITE, 'reels.html')) }));

const cav = (page, op, arg) => sw.evaluate(async ({ url, op, arg }) => {
  const [tab] = await chrome.tabs.query({ url });
  const ops = {
    exec: (c) => globalThis.__cav.exec(c),
    docks: () => globalThis.__cav.docks(),
    ui: (sel) => globalThis.__cav.ui(sel),
  };
  const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: ops[op], args: arg === undefined ? [] : [arg] });
  return res.result;
}, { url: page.url(), op, arg });
const playing = (page, sel) => page.waitForFunction((s) => document.querySelector(s)?.currentTime > 1, sel);
const seek = async (page, t) => { await cav(page, 'exec', { type: 'seekTo', t }); await sleep(600); };
const clickUi = async (page, sel) => {
  const r = await cav(page, 'ui', sel);
  await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
};

async function captureRaw(loc) {
  await sw.evaluate((language) => chrome.storage.sync.set({ language }), UI_LANG[loc]);
  await sleep(300);
  const raw = (n) => path.join(RAW, `${loc}-${n}.png`);

  // 1. Feed: bar beside the post, progress bar with hover time.
  const feed = await ctx.newPage();
  await feed.goto('https://www.instagram.com/');
  await playing(feed, '#v');
  await seek(feed, 47);
  await sleep(1500);
  const d1 = (await cav(feed, 'docks')).find((d) => d.shown);
  await feed.mouse.move(d1.bar.x + d1.bar.w * 0.62, d1.bar.y + d1.bar.h - 5);
  await sleep(400);
  await feed.screenshot({ path: raw(1) });
  await feed.close();

  // 2. Reels: dragging the progress bar.
  const reels = await ctx.newPage();
  await reels.goto('https://www.instagram.com/reels/demo/');
  await playing(reels, '#r');
  await sleep(1500);
  const d2 = (await cav(reels, 'docks')).find((d) => d.shown);
  const y = d2.bar.y + d2.bar.h - 5;
  await reels.mouse.move(d2.bar.x + d2.bar.w * 0.12, y);
  await reels.mouse.down();
  await reels.mouse.move(d2.bar.x + d2.bar.w * 0.46, y, { steps: 10 });
  await sleep(300);
  await reels.screenshot({ path: raw(2) });
  await reels.mouse.up();
  await reels.close();

  // 3. Course player that blocks skipping: full panel, exact time typed, speed menu open.
  const course = await ctx.newPage();
  await course.goto(`http://127.0.0.1:${PORT}/course.html`);
  await playing(course, '#c');
  await seek(course, 125);
  await cav(course, 'exec', { type: 'rate', r: 1.5 });
  await sleep(500);
  await cav(course, 'exec', { type: 'panel', show: true });
  await sleep(1600);
  await clickUi(course, '.go [data-u="m"]');
  await course.keyboard.type('0320');
  await clickUi(course, '[data-a="speedMenu"]');
  await course.mouse.move(5, 5);
  await sleep(300);
  await course.screenshot({ path: raw(3) });

  // 4. Popup over the course page (with the bar shown on hover).
  await cav(course, 'exec', { type: 'panel', show: false });
  const vr = await course.locator('.player').boundingBox();
  await course.mouse.move(vr.x + vr.width * 0.6, vr.y + vr.height * 0.4);
  await sleep(600);
  await course.screenshot({ path: raw(4) });
  const pop = await ctx.newPage();
  await pop.setViewportSize({ width: 348, height: 600 });
  await pop.addInitScript((u) => {
    const q = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = () => q({ url: u });
  }, course.url());
  await pop.emulateMedia({ colorScheme: 'dark' });
  await pop.goto(`chrome-extension://${extId}/src/popup.html`);
  await pop.waitForSelector('#main:not([hidden])');
  await pop.waitForSelector('.site:not([hidden])');
  await sleep(900);
  await pop.locator('body').screenshot({ path: raw('popup') });
  await pop.close();
  await course.close();

  // 5. Options page.
  const opt = await ctx.newPage();
  await opt.emulateMedia({ colorScheme: 'dark' });
  await opt.goto(`chrome-extension://${extId}/src/options.html`);
  await sleep(600);
  await opt.screenshot({ path: raw(5) });
  await opt.close();
}

// ---------------------------------------------------------------- composition

const icon = `data:image/png;base64,${fs.readFileSync(path.join(EXT, 'icons/icon128.png')).toString('base64')}`;
const img = (p) => `data:image/png;base64,${fs.readFileSync(p).toString('base64')}`;
const SPECTRUM = '#e5484d,#f5a524,#30a46c,#3e63dd,#8e4ec6';

const BASE_CSS = `
*{box-sizing:border-box;margin:0}
body{background:#0b0b0c;color:#ededef;font-family:-apple-system,"SF Pro Display","Helvetica Neue",Helvetica,Arial,sans-serif;overflow:hidden;position:relative}
body::before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 45% 55% at 88% 0%,rgba(62,99,221,.22),transparent 70%),radial-gradient(ellipse 35% 45% at 70% 100%,rgba(142,78,198,.16),transparent 70%)}
.brand{display:flex;align-items:center;gap:10px;font-size:15px;font-weight:600;color:#cfcfd4}
.brand img{width:26px;height:26px;border-radius:6px}
.line{display:inline-block;height:2px;background:linear-gradient(90deg,${SPECTRUM})}
`;

function shotHtml({ title, sub, raw, popup }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
body{width:1280px;height:800px}
.head{position:absolute;left:60px;top:38px;right:60px}
h1{font-size:40px;font-weight:600;letter-spacing:-.03em;margin:18px 0 8px}
p{font-size:18px;color:#a1a1a8}
.win{position:absolute;left:60px;right:60px;top:188px;border-radius:12px;overflow:hidden;background:#161618;border:1px solid rgba(255,255,255,.1);box-shadow:0 30px 80px rgba(0,0,0,.55)}
.bar{height:36px;display:flex;align-items:center;gap:8px;padding:0 14px;background:#1c1c1f;border-bottom:1px solid rgba(255,255,255,.06)}
.bar i{width:11px;height:11px;border-radius:50%;background:#3a3a3e}
.bar .url{flex:1;height:22px;margin:0 60px;border-radius:6px;background:#111113}
.bar .ext{width:22px;height:22px;border-radius:5px;${popup ? 'background:#2a2a2e;' : ''}display:grid;place-items:center}
.bar .ext img{width:16px;height:16px;border-radius:3px}
.win > img{display:block;width:100%}
.popup{position:absolute;right:74px;top:232px;width:348px;border-radius:10px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.12)}
.popup img{display:block;width:100%}
</style></head><body>
<div class="head"><div class="brand"><img src="${icon}">Control Any Video <span class="line" style="width:40px;margin-left:6px"></span></div><h1>${title}</h1><p>${sub}</p></div>
<div class="win"><div class="bar"><i></i><i></i><i></i><span class="url"></span><span class="ext"><img src="${icon}"></span></div><img src="${raw}"></div>
${popup ? `<div class="popup"><img src="${popup}"></div>` : ''}
</body></html>`;
}

function tileHtml({ w, h, tagline, badges }) {
  const big = w > 1000;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
body{width:${w}px;height:${h}px;display:grid;grid-template-columns:1fr ${big ? '360px' : '120px'};align-items:center;padding:0 ${big ? 90 : 28}px;gap:${big ? 60 : 16}px}
.copy{display:grid;gap:${big ? 26 : 12}px;position:relative}
.name{display:flex;align-items:center;gap:${big ? 18 : 10}px;font-size:${big ? 30 : 17}px;font-weight:600}
.name img{width:${big ? 64 : 34}px;height:${big ? 64 : 34}px;border-radius:${big ? 14 : 8}px}
h2{font-size:${big ? 54 : 22}px;line-height:1.05;font-weight:600;letter-spacing:-.03em}
.badges{display:flex;gap:${big ? 12 : 6}px;flex-wrap:wrap}
.badges span{border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:${big ? '8px 16px' : '3px 8px'};font-size:${big ? 18 : 10}px;color:#cfd0d4}
.art{position:relative;display:flex;align-items:flex-end;gap:${big ? 12 : 5}px;height:${big ? 420 : 210}px}
.post{flex:1;height:100%;border-radius:${big ? 10 : 6}px;position:relative;overflow:hidden;background:radial-gradient(ellipse 70% 45% at 30% 30%,rgba(62,99,221,.75),transparent 70%),radial-gradient(ellipse 60% 50% at 75% 65%,rgba(142,78,198,.6),transparent 70%),radial-gradient(ellipse 80% 35% at 50% 100%,rgba(229,72,77,.4),transparent 70%),#111318}
.seek{position:absolute;left:${big ? 12 : 6}px;right:${big ? 12 : 6}px;bottom:${big ? 12 : 6}px;height:${big ? 5 : 3}px;border-radius:3px;background:rgba(255,255,255,.32)}
.seek b{position:absolute;inset:0 58% 0 0;border-radius:3px;background:linear-gradient(90deg,${SPECTRUM});background-size:238% 100%}
.dock{width:${big ? 52 : 24}px;padding:${big ? 6 : 3}px;margin-bottom:${big ? 26 : 12}px;display:flex;flex-direction:column;align-items:center;gap:${big ? 4 : 2}px;border-radius:${big ? 9 : 5}px;background:#111113;border:1px solid rgba(255,255,255,.1);color:#c9c9ce;font-size:${big ? 13 : 6}px;font-weight:600}
.dock span{height:${big ? 30 : 13}px;display:grid;place-items:center}
.dock .l{height:2px;width:60%;background:linear-gradient(90deg,${SPECTRUM})}
</style></head><body>
<div class="copy"><div class="name"><img src="${icon}">Control Any Video</div><h2>${tagline}</h2>
<div class="badges">${badges.map((b) => `<span>${b}</span>`).join('')}</div></div>
<div class="art"><div class="post"><div class="seek"><b></b></div></div>
<div class="dock"><span class="l"></span><span>−10</span><span>−5</span><span>▶</span><span>+5</span><span>+10</span><span>···</span></div></div>
</body></html>`;
}

async function render(html, file, { w, h, transparent = false }) {
  const b = await chromium.launch({ ...launchOpts, headless: true });
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.setContent(html, { waitUntil: 'load' });
  await p.screenshot({ path: file, omitBackground: transparent });
  await b.close();
}

for (const loc of Object.keys(COPY)) {
  console.log(`capturing ${loc}…`);
  await captureRaw(loc);
  const dir = path.join(OUT, loc);
  fs.mkdirSync(dir, { recursive: true });
  for (const [i, [title, sub]] of COPY[loc].shots.entries()) {
    const n = i + 1;
    const raw = img(path.join(RAW, `${loc}-${[1, 2, 3, 4, 5][i]}.png`));
    const popup = n === 4 ? img(path.join(RAW, `${loc}-popup.png`)) : null;
    await render(shotHtml({ title, sub, raw, popup }), path.join(dir, `screenshot-${n}.png`), { w: 1280, h: 800 });
  }
  await render(tileHtml({ w: 440, h: 280, ...COPY[loc] }), path.join(dir, 'promo-small-440x280.png'), { w: 440, h: 280 });
  await render(tileHtml({ w: 1400, h: 560, ...COPY[loc] }), path.join(dir, 'promo-marquee-1400x560.png'), { w: 1400, h: 560 });
}

// Store icon: 96 px artwork centered on a transparent 128 px canvas, as the store recommends.
await render(
  `<!doctype html><html><body style="margin:0;width:128px;height:128px;display:grid;place-items:center;background:transparent"><img src="data:image/png;base64,${fs.readFileSync(path.join(EXT, 'icons/icon128.png')).toString('base64')}" style="width:96px;height:96px"></body></html>`,
  path.join(OUT, 'store-icon-128.png'),
  { w: 128, h: 128, transparent: true },
);

await sw.evaluate(() => chrome.storage.sync.set({ language: 'auto' }));
await ctx.close();
server.close();
console.log(`done → ${OUT}`);
