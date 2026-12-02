const $ = (s) => document.querySelector(s);
const keyOf = (v) => `${v.frameId}:${v.id}`;

let tabId = null;
let tabHost = '';
let videos = [];
let selected = null;
let scrubbing = false;

const fmt = (t) => {
  if (!Number.isFinite(t)) return '--:--';
  t = Math.max(0, Math.floor(t));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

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
      await chrome.scripting.executeScript({ target, files: ['src/templates.js', 'src/content.js'] });
      results = await listVideos();
    }
  } catch {
    return showEmpty('Esta página não permite extensões (ex.: chrome://, loja de extensões).');
  }
  videos = results
    .flatMap((r) => (r.result ?? []).map((v) => ({ ...v, frameId: r.frameId })))
    .sort((a, b) => b.score - a.score);
  if (!videos.length) return showEmpty('Nenhum vídeo encontrado nesta página.');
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
    const label = `Vídeo ${i + 1} · ${x.width}×${x.height} · ${fmt(x.current)}/${fmt(x.end)}${x.paused ? '' : ' ▶'}${x.src ? ` · ${x.src}` : ''}`;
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
  $('#dur').textContent = v.live ? 'ao vivo' : fmt(v.end);
  $('#play').textContent = v.paused ? '▶' : '❚❚';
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
$('#goForm').addEventListener('submit', (e) => {
  e.preventDefault();
  exec({ type: 'seekText', text: $('#goInput').value });
});
$('#scrub').addEventListener('input', () => {
  scrubbing = true;
  const v = current();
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
  if (!site) {
    $('.site').hidden = true;
    return;
  }
  const { dockDisabledHosts } = await chrome.storage.sync.get({ dockDisabledHosts: [] });
  box.checked = site.dockable && !dockDisabledHosts.includes(tabHost);
  box.disabled = !site.dockable;
  $('#layout').textContent = site.dockable
    ? `Layout: ${site.template}`
    : `Layout: ${site.template} (o site já tem controles bons; use o painel ou os atalhos)`;
}

$('#dock').addEventListener('change', async (e) => {
  const { dockDisabledHosts } = await chrome.storage.sync.get({ dockDisabledHosts: [] });
  const set = new Set(dockDisabledHosts);
  if (e.target.checked) set.delete(tabHost);
  else set.add(tabHost);
  await chrome.storage.sync.set({ dockDisabledHosts: [...set] });
});

$('#shortcuts').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  if (tabId == null) return showEmpty('Nenhuma aba ativa.');
  try { tabHost = new URL(tab.url).hostname; } catch { /* no url access */ }
  await load();
  await loadSite();
  setInterval(() => { if (!scrubbing) load(); }, 800);
})();
