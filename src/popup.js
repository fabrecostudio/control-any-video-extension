const $ = (s) => document.querySelector(s);
const { t } = globalThis.__cavI18n;
const { fmt, goTime, onlyDigits, hostListed, hostMatches } = globalThis.__cavUtil;
const keyOf = (v) => `${v.frameId}:${v.id}`;
const ICON = {
  play: '<svg viewBox="0 0 16 16"><path d="M5 3.2v9.6L12.6 8z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 16 16"><path d="M4.5 3.5h2.2v9H4.5zM9.3 3.5h2.2v9H9.3z" fill="currentColor"/></svg>',
};

let tabId = null;
let tabHost = '';
let videos = [];
let selected = null;
let scrubbing = false;

async function listVideos() {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => globalThis.__cav?.list() ?? null,
  });
  return results;
}

async function load() {
  let results;
  try {
    results = await listVideos();
    if (results.every((r) => r.result == null)) {
      const target = { tabId, allFrames: true };
      await chrome.scripting.executeScript({ target, files: ['src/guard.js'], world: 'MAIN' }).catch(() => {});
      await chrome.scripting.executeScript({ target, files: ['src/util.js', 'src/i18n.js', 'src/templates.js', 'src/content.js'] });
      results = await listVideos();
    }
  } catch {
    return showEmpty(t('restricted'));
  }
  videos = results
    .flatMap((r) => (r.result ?? []).map((v) => ({ ...v, frameId: r.frameId })))
    .sort((a, b) => b.score - a.score);
  if (!videos.length) return showEmpty(t('noVideoPage'));
  if (!selected || !videos.some((v) => keyOf(v) === selected)) selected = keyOf(videos[0]);
  render();
}

function showEmpty(msg) {
  $('#main').hidden = true;
  $('#empty').hidden = false;
  $('#empty').textContent = msg;
}

function current() {
  return videos.find((v) => keyOf(v) === selected);
}

function render() {
  const v = current();
  if (!v) return;
  $('#empty').hidden = true;
  $('#main').hidden = false;

  const sel = $('#videos');
  sel.hidden = videos.length < 2;
  const opts = videos.map((x, i) => {
    const label = `${t('videoLabel', i + 1)} · ${x.width}×${x.height} · ${fmt(x.current)}/${fmt(x.end)}${x.paused ? '' : ` · ${t('playing')}`}${x.src ? ` · ${x.src}` : ''}`;
    return [keyOf(x), label];
  });
  if (sel.options.length !== opts.length || opts.some(([k], i) => sel.options[i].value !== k)) {
    sel.replaceChildren(...opts.map(([k, l]) => new Option(l, k)));
  } else {
    opts.forEach(([, l], i) => { sel.options[i].textContent = l; });
  }
  sel.value = selected;

  if (!scrubbing) {
    $('#cur').textContent = fmt(v.current);
    const span = v.end - v.start;
    $('#scrub').value = String(span > 0 ? Math.round(((v.current - v.start) / span) * 1000) : 0);
  }
  $('#scrub').style.setProperty('--p', `${$('#scrub').value / 10}%`);
  $('#goHField').hidden = !(v.end >= 3600);
  $('#dur').textContent = v.live ? t('live') : fmt(v.end);
  const icon = v.paused ? 'play' : 'pause';
  if ($('#play').dataset.icon !== icon) {
    $('#play').dataset.icon = icon;
    $('#play').innerHTML = ICON[icon];
  }
  $('#lock').checked = v.locked;
  for (const b of document.querySelectorAll('[data-rate]')) {
    b.classList.toggle('on', Math.abs(Number(b.dataset.rate) - v.rate) < 0.01);
  }
}

async function exec(cmd) {
  const v = current();
  if (!v) return;
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [v.frameId] },
      func: (c) => globalThis.__cav?.exec(c),
      args: [{ ...cmd, id: v.id }],
    });
    if (res?.result?.info) {
      Object.assign(v, res.result.info);
      render();
    }
  } catch { /* frame gone */ }
}

$('#videos').addEventListener('change', (e) => {
  selected = e.target.value;
  render();
  exec({ type: 'select' });
});
for (const b of document.querySelectorAll('[data-seek]')) {
  b.addEventListener('click', () => exec({ type: 'seekBy', s: Number(b.dataset.seek) }));
}
for (const b of document.querySelectorAll('[data-rate]')) {
  b.addEventListener('click', () => exec({ type: 'rate', r: Number(b.dataset.rate) }));
}
$('#play').addEventListener('click', () => exec({ type: 'toggle' }));
$('#lock').addEventListener('change', (e) => exec({ type: 'lock', on: e.target.checked }));
const goFields = () => [$('#goHField').hidden ? null : $('#goH'), $('#goM'), $('#goS')].filter(Boolean);
$('#goForm').addEventListener('input', (e) => {
  const f = e.target;
  f.value = onlyDigits(f.value);
  f.classList.remove('bad');
  const fields = goFields();
  const next = fields[fields.indexOf(f) + 1];
  if (f.value.length === 2 && next) { next.focus(); next.select(); }
});
$('#goForm').addEventListener('keydown', (e) => {
  const fields = goFields();
  const prev = fields[fields.indexOf(e.target) - 1];
  if (e.key === 'Backspace' && e.target.value === '' && prev) { e.preventDefault(); prev.focus(); }
});
$('#goForm').addEventListener('focusin', (e) => e.target.select?.());
$('#goForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const res = goTime({ h: $('#goH').value, m: $('#goM').value, s: $('#goS').value }, !$('#goHField').hidden);
  $('#goM').classList.toggle('bad', res.bad.includes('m'));
  $('#goS').classList.toggle('bad', res.bad.includes('s'));
  if (res.error === 'empty') return $('#goM').focus();
  if (!res.error) exec({ type: 'seekTo', t: res.time });
});
$('#scrub').addEventListener('input', () => {
  scrubbing = true;
  const v = current();
  $('#scrub').style.setProperty('--p', `${$('#scrub').value / 10}%`);
  if (v) $('#cur').textContent = fmt(v.start + (v.end - v.start) * ($('#scrub').value / 1000));
});
$('#scrub').addEventListener('change', () => {
  scrubbing = false;
  const v = current();
  if (v) exec({ type: 'seekTo', t: v.start + (v.end - v.start) * ($('#scrub').value / 1000) });
});
$('#panel').addEventListener('click', async () => {
  await exec({ type: 'select' });
  const v = current();
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [v.frameId] },
    func: () => globalThis.__cav?.exec({ type: 'panel', show: true }),
  }).catch(() => {});
  window.close();
});
async function loadSite() {
  let site = null;
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: () => globalThis.__cav?.siteInfo() ?? null,
    });
    site = res?.result;
  } catch { /* restricted page */ }
  const box = $('#dock');
  if (!site) return;
  $('.site').hidden = false;
  const { dockDisabledHosts } = await chrome.storage.sync.get({ dockDisabledHosts: [] });
  box.checked = (site.dockable || site.seekbar) && !hostListed(dockDisabledHosts, tabHost);
  box.disabled = !(site.dockable || site.seekbar);
  $('#layout').textContent = t(site.dockable || site.seekbar ? 'layout' : 'layoutNative', site.template);
  $('#dragHint').hidden = !site.dockable;
  siteHost = site.host;
  const { dockPositions } = await chrome.storage.sync.get({ dockPositions: {} });
  $('#resetPos').hidden = !Object.keys(dockPositions).some((k) => k.startsWith(`${siteHost}|`));
}

let siteHost = '';

$('#resetPos').addEventListener('click', async (e) => {
  e.preventDefault();
  const { dockPositions } = await chrome.storage.sync.get({ dockPositions: {} });
  const next = Object.fromEntries(Object.entries(dockPositions).filter(([k]) => !k.startsWith(`${siteHost}|`)));
  await chrome.storage.sync.set({ dockPositions: next });
  $('#resetPos').hidden = true;
});

$('#dock').addEventListener('change', async (e) => {
  const { dockDisabledHosts } = await chrome.storage.sync.get({ dockDisabledHosts: [] });
  const next = dockDisabledHosts.filter((h) => !hostMatches(h, tabHost));
  if (!e.target.checked) next.push(tabHost);
  await chrome.storage.sync.set({ dockDisabledHosts: next });
});

$('#settings').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

$('#shortcuts').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

(async () => {
  const lang = await globalThis.__cavI18n.load();
  document.documentElement.lang = lang;
  globalThis.__cavI18n.apply(document);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  if (tabId == null) return showEmpty(t('noTab'));
  try { tabHost = new URL(tab.url).hostname; } catch { /* no url access */ }
  await load();
  await loadSite();
  setInterval(() => { if (!scrubbing) load(); }, 800);
})();
