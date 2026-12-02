import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../../', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', root), 'utf8'));
const exists = (p) => fs.existsSync(new URL(p, root));

test('manifest v3 basics for the Chrome Web Store / Edge Add-ons', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.ok(manifest.default_locale && exists(`_locales/${manifest.default_locale}/messages.json`));
  for (const size of ['16', '32', '48', '128']) assert.ok(exists(manifest.icons[size]), `icon ${size}`);
});

test('every file the manifest points to exists', () => {
  const files = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    manifest.options_ui.page,
    ...Object.values(manifest.action.default_icon),
    ...manifest.content_scripts.flatMap((c) => c.js),
  ];
  for (const f of files) assert.ok(exists(f), f);
});

test('extension pages only load local scripts that exist', () => {
  for (const page of [manifest.action.default_popup, manifest.options_ui.page]) {
    const html = fs.readFileSync(new URL(page, root), 'utf8');
    const dir = page.slice(0, page.lastIndexOf('/') + 1);
    for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
      assert.ok(!/^https?:/.test(src), `${page} loads remote ${src}`);
      assert.ok(exists(dir + src), `${page} → ${src}`);
    }
  }
});

test('content scripts load helpers before content.js, guard runs first in the page world', () => {
  const [guard, main] = manifest.content_scripts;
  assert.equal(guard.world, 'MAIN');
  assert.equal(guard.run_at, 'document_start');
  assert.deepEqual(main.js, ['src/util.js', 'src/i18n.js', 'src/templates.js', 'src/content.js']);
});

test('scripts injected at runtime match the manifest list', () => {
  const list = JSON.stringify(manifest.content_scripts[1].js);
  for (const f of ['src/background.js', 'src/popup.js']) {
    const src = fs.readFileSync(new URL(f, root), 'utf8');
    const m = src.match(/files: (\[[^\]]*'src\/content\.js'\])/);
    assert.ok(m, `${f} injects content.js`);
    assert.equal(JSON.stringify(JSON.parse(m[1].replace(/'/g, '"'))), list, f);
  }
});
