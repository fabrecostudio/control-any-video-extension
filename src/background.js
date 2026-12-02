const COMMANDS = {
  'toggle-panel': { type: 'panel' },
  'seek-back': { type: 'seekBy', s: -10 },
  'seek-forward': { type: 'seekBy', s: 10 },
  'play-pause': { type: 'toggle' },
  'speed-up': { type: 'rateStep', dir: 1 },
  'speed-down': { type: 'rateStep', dir: -1 },
};

async function bestFrame(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => globalThis.__cav?.summary() ?? null,
  });
  let best = null;
  for (const r of results) {
    const s = r.result;
    if (!s || !s.count) continue;
    if (!best || s.score > best.score) best = { frameId: r.frameId, score: s.score };
  }
  return best;
}

async function runCommand(command, tab) {
  const cmd = COMMANDS[command];
  if (!cmd) return;
  try {
    tab ??= (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (!tab?.id) return;
    const best = await bestFrame(tab.id);
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [best ? best.frameId : 0] },
      func: (c) => globalThis.__cav?.exec(c),
      args: [cmd],
    });
  } catch {
    // Restricted pages (chrome://, Web Store) can't be scripted.
  }
}

chrome.commands.onCommand.addListener(runCommand);
// Lets the E2E suite drive the same code path a keyboard shortcut takes.
globalThis.__cavRunCommand = runCommand;

// Content scripts aren't present in tabs that were open before install; inject them now.
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*', 'file://*/*'] });
  for (const tab of tabs) {
    const target = { tabId: tab.id, allFrames: true };
    chrome.scripting.executeScript({ target, files: ['src/guard.js'], world: 'MAIN' }).catch(() => {});
    chrome.scripting.executeScript({ target, files: ['src/util.js', 'src/i18n.js', 'src/templates.js', 'src/content.js'] }).catch(() => {});
  }
});
