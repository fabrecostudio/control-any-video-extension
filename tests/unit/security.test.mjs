// Guards the "no network, no remote code" promise made in the README and SECURITY.md.
// Changing any expectation here must be a deliberate, reviewed decision.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const srcFiles = fs.readdirSync(new URL('src/', root)).map((f) => `src/${f}`);
const jsFiles = srcFiles.filter((f) => f.endsWith('.js'));

test('manifest asks only for the permissions the extension needs', () => {
  assert.deepEqual([...manifest.permissions].sort(), ['scripting', 'storage']);
  assert.deepEqual(manifest.host_permissions, ['<all_urls>']);
  assert.equal(manifest.optional_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
});

test('manifest does not loosen CSP or expose the extension to web pages', () => {
  for (const key of ['content_security_policy', 'externally_connectable', 'web_accessible_resources', 'update_url', 'key']) {
    assert.equal(manifest[key], undefined, key);
  }
});

test('code never talks to the network or runs strings as code', () => {
  const banned = [
    /\bfetch\s*\(/,
    /\bXMLHttpRequest\b/,
    /\bWebSocket\b/,
    /\bEventSource\b/,
    /\bsendBeacon\b/,
    /\bRTCPeerConnection\b/,
    /\beval\s*\(/,
    /\bnew\s+Function\b/,
    /\bimportScripts\b/,
    /\bimport\s*\(/,
    /\bset(Timeout|Interval)\s*\(\s*['"`]/,
    /chrome\.runtime\.(connectExternal|onMessageExternal|onConnectExternal)/,
    /chrome\.(cookies|history|webRequest|downloads|identity)\b/,
  ];
  for (const f of jsFiles) {
    const src = read(f);
    for (const re of banned) assert.ok(!re.test(src), `${f} matches ${re}`);
  }
});

test('code has no hardcoded remote URLs (match patterns excepted)', () => {
  for (const f of jsFiles) {
    for (const [url] of read(f).matchAll(/https?:\/\/[^\s'"`)]+/g)) {
      assert.match(url, /^https?:\/\/\*\/\*$/, `${f} contains ${url}`);
    }
  }
});

test('extension pages load no remote scripts, styles, frames or images', () => {
  for (const f of srcFiles.filter((p) => p.endsWith('.html'))) {
    const html = read(f);
    for (const [, tag, url] of html.matchAll(/<(script|link|iframe|img|object|embed)\b[^>]*\b(?:src|href)="([^"]+)"/g)) {
      assert.ok(!/^(https?:)?\/\//.test(url), `${f} <${tag}> loads ${url}`);
    }
  }
  for (const f of srcFiles.filter((p) => p.endsWith('.css'))) {
    assert.ok(!/(@import|url\()\s*['"]?(https?:)?\/\//.test(read(f)), `${f} loads a remote resource`);
  }
});
