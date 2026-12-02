import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { __cavTemplates: T } = load(['templates.js']);
const id = (host, path = '/') => T.match(host, path).id;

test('site templates', () => {
  assert.equal(id('www.instagram.com'), 'instagram');
  assert.equal(id('www.instagram.com', '/reels/abc/'), 'instagram-vertical');
  assert.equal(id('www.instagram.com', '/reel/abc/'), 'instagram-vertical');
  assert.equal(id('www.instagram.com', '/p/abc/'), 'instagram-vertical');
  assert.equal(id('www.instagram.com', '/stories/u/1/'), 'instagram-vertical');
  assert.equal(id('www.tiktok.com', '/@u/video/1'), 'tiktok');
  assert.equal(id('m.facebook.com', '/reel/1'), 'facebook-vertical');
  assert.equal(id('www.facebook.com'), 'facebook');
  assert.equal(id('www.youtube.com', '/watch'), 'youtube');
  assert.equal(id('www.youtube.com', '/shorts/x'), 'youtube-shorts');
  assert.equal(id('www.youtube-nocookie.com', '/embed/x'), 'youtube-embed');
  assert.equal(id('x.com'), 'x');
  assert.equal(id('twitter.com'), 'x');
  assert.equal(id('example.com'), 'default');
});

test('lookalike hosts do not match', () => {
  assert.equal(id('notinstagram.com'), 'default');
  assert.equal(id('instagram.com.evil.io'), 'default');
});

test('every template is well formed', () => {
  const places = new Set(['left', 'right', 'below', 'inside']);
  for (const t of [...T.sites, T.fallback]) {
    assert.ok(Array.isArray(t.place), t.id);
    for (const p of t.place) assert.ok(places.has(p), `${t.id}: ${p}`);
  }
  assert.equal(new Set(T.sites.map((t) => t.id)).size, T.sites.length, 'ids are unique');
});
