const $ = (s) => document.querySelector(s);
const I18N = globalThis.__cavI18n;
const { normalizeHost } = globalThis.__cavUtil;
const DEFAULTS = { language: 'auto', dockEnabled: true, seekbarEnabled: true, dockDisabledHosts: [], dockPositions: {} };
let savedTimer = 0;

function flashSaved() {
  $('#saved').hidden = false;
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => { $('#saved').hidden = true; }, 1200);
}

async function save(patch) {
  await chrome.storage.sync.set(patch);
  flashSaved();
}

function renderLanguage(pref) {
  const sel = $('#language');
  const detected = I18N.NAMES[I18N.detect()];
  sel.replaceChildren(
    new Option(I18N.t('optAuto', detected), 'auto'),
    ...I18N.SUPPORTED.map((l) => new Option(I18N.NAMES[l], l)),
  );
  sel.value = pref;
}

function renderSites(hosts) {
  const list = $('#sites');
  if (!hosts.length) {
    const li = document.createElement('li');
    li.className = 'none';
    li.textContent = I18N.t('optNoSites');
    list.replaceChildren(li);
    return;
  }
  list.replaceChildren(...hosts.map((h) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = h;
    const btn = document.createElement('button');
    btn.textContent = I18N.t('optRemove');
    btn.addEventListener('click', async () => {
      const { dockDisabledHosts } = await chrome.storage.sync.get(DEFAULTS);
      await save({ dockDisabledHosts: dockDisabledHosts.filter((x) => x !== h) });
    });
    li.append(name, btn);
    return li;
  }));
}

function renderPositions(positions) {
  const hosts = [...new Set(Object.keys(positions).map((k) => k.split('|')[0]))].sort();
  const list = $('#positions');
  if (!hosts.length) {
    const li = document.createElement('li');
    li.className = 'none';
    li.textContent = I18N.t('optNoPositions');
    list.replaceChildren(li);
    return;
  }
  list.replaceChildren(...hosts.map((h) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = h;
    const btn = document.createElement('button');
    btn.textContent = I18N.t('optResetPos');
    btn.addEventListener('click', async () => {
      const { dockPositions } = await chrome.storage.sync.get(DEFAULTS);
      await save({ dockPositions: Object.fromEntries(Object.entries(dockPositions).filter(([k]) => !k.startsWith(`${h}|`))) });
    });
    li.append(name, btn);
    return li;
  }));
}

async function render() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  await I18N.load();
  document.documentElement.lang = I18N.lang;
  I18N.apply(document);
  renderLanguage(s.language);
  $('#dockEnabled').checked = s.dockEnabled;
  $('#seekbarEnabled').checked = s.seekbarEnabled;
  renderSites(s.dockDisabledHosts);
  renderPositions(s.dockPositions);
}

$('#language').addEventListener('change', (e) => save({ language: e.target.value }));
$('#dockEnabled').addEventListener('change', (e) => save({ dockEnabled: e.target.checked }));
$('#seekbarEnabled').addEventListener('change', (e) => save({ seekbarEnabled: e.target.checked }));
$('#addSite').addEventListener('submit', async (e) => {
  e.preventDefault();
  const host = normalizeHost($('#siteInput').value);
  $('#siteError').hidden = !!host;
  if (!host) return;
  const { dockDisabledHosts } = await chrome.storage.sync.get(DEFAULTS);
  if (!dockDisabledHosts.includes(host)) await save({ dockDisabledHosts: [...dockDisabledHosts, host] });
  $('#siteInput').value = '';
});
$('#siteInput').addEventListener('input', () => { $('#siteError').hidden = true; });
$('#shortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
chrome.storage.onChanged.addListener((_, area) => { if (area === 'sync') render(); });

render();
