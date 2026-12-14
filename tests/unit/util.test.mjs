import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, plain } from './load.mjs';

const U = plain(load(['util.js']).__cavUtil);
const video = (o = {}) => ({ currentTime: 0, duration: 120, seekable: { length: 0 }, ...o });

test('fmt', () => {
  assert.equal(U.fmt(0), '0:00');
  assert.equal(U.fmt(5.9), '0:05');
  assert.equal(U.fmt(83), '1:23');
  assert.equal(U.fmt(3723), '1:02:03');
  assert.equal(U.fmt(-4), '0:00');
  assert.equal(U.fmt(Infinity), '--:--');
  assert.equal(U.fmt(NaN), '--:--');
});

test('range: finite duration, live seekable window, nothing loaded', () => {
  assert.deepEqual(U.range(video()), [0, 120]);
  const live = video({ duration: Infinity, seekable: { length: 2, start: () => 100, end: (i) => [150, 400][i] } });
  assert.deepEqual(U.range(live), [100, 400]);
  assert.deepEqual(U.range(video({ duration: NaN, currentTime: 7 })), [0, 7]);
});

test('parseTime: absolute formats', () => {
  const v = video();
  for (const [input, out] of [
    ['83', 83], ['1:23', 83], ['01:02:03', 3723], ['1h2m3s', 3723], ['90s', 90], ['2min', 120],
    ['1m30s', 90], ['1,5', 1.5], ['  45 ', 45], ['50%', 60], ['0%', 0],
  ]) assert.equal(U.parseTime(input, v), out, input);
});

test('parseTime: relative and invalid', () => {
  const v = video({ currentTime: 50 });
  assert.equal(U.parseTime('+30', v), 80);
  assert.equal(U.parseTime('-1:00', v), -10);
  assert.equal(U.parseTime('+10%', v), 62);
  for (const bad of ['', 'abc', '1:2:3:4', '1x', 'h', '1:aa']) assert.equal(U.parseTime(bad, v), null, bad);
});

test('stepRate walks the preset list and stops at the ends', () => {
  assert.equal(U.stepRate(1, 1), 1.25);
  assert.equal(U.stepRate(1, -1), 0.75);
  assert.equal(U.stepRate(1.1, 1), 1.25);
  assert.equal(U.stepRate(1.1, -1), 1);
  assert.equal(U.stepRate(16, 1), 16);
  assert.equal(U.stepRate(0.25, -1), 0.25);
});

test('goTime: min/sec boxes', () => {
  assert.deepEqual(U.goTime({ m: '1', s: '10' }, false), { time: 70, bad: [] });
  assert.deepEqual(U.goTime({ m: '2', s: '' }, false), { time: 120, bad: [] });
  assert.deepEqual(U.goTime({ m: '', s: '45' }, false), { time: 45, bad: [] });
  assert.deepEqual(U.goTime({ m: '99', s: '00' }, false), { time: 5940, bad: [] });
  assert.deepEqual(U.goTime({ m: '', s: '' }, false), { error: 'empty', bad: [] });
  assert.deepEqual(U.goTime({ m: '1', s: '75' }, false), { error: 'range', bad: ['s'] });
});

test('goTime: with the hours box', () => {
  assert.deepEqual(U.goTime({ h: '1', m: '02', s: '03' }, true), { time: 3723, bad: [] });
  assert.deepEqual(U.goTime({ h: '1', m: '', s: '' }, true), { time: 3600, bad: [] });
  assert.deepEqual(U.goTime({ h: '1', m: '60', s: '60' }, true), { error: 'range', bad: ['m', 's'] });
  assert.deepEqual(U.goTime({ h: '5', m: '', s: '' }, false), { error: 'empty', bad: [] });
});

test('onlyDigits', () => {
  assert.equal(U.onlyDigits('1a2b3'), '12');
  assert.equal(U.onlyDigits('x'), '');
  assert.equal(U.onlyDigits('12345', 3), '123');
});

const SIZES = { v: { w: 46, h: 206 }, h: { w: 280, h: 38 } };
const R = { left: 300, top: 100, right: 770, bottom: 685, width: 470, height: 585 };

test('dockOrientAt: left/right → vertical, above/below → horizontal, inside unchanged', () => {
  assert.equal(U.dockOrientAt(250, 400, R, 'h'), 'v');
  assert.equal(U.dockOrientAt(800, 400, R, 'h'), 'v');
  assert.equal(U.dockOrientAt(535, 60, R, 'v'), 'h');
  assert.equal(U.dockOrientAt(535, 720, R, 'v'), 'h');
  assert.equal(U.dockOrientAt(400, 300, R, 'h'), 'h');
  assert.equal(U.dockOrientAt(200, 50, R, 'h'), 'v');
});

test('dockPosFromDrop: the pointer picks the side, the dock center the spot', () => {
  assert.deepEqual(U.dockPosFromDrop(250, 400, 250, 400, R, 'v', SIZES), { o: 'v', x: ['b', 27], y: ['i', 0.52] });
  assert.deepEqual(U.dockPosFromDrop(800, 400, 800, 400, R, 'v', SIZES).x, ['a', 7]);
  const above = U.dockPosFromDrop(535, 60, 535, 60, R, 'h', SIZES);
  assert.deepEqual([above.y, above.x], [['b', 21], ['i', 0.5]]);
  // Pointer left of the video but the dock overlaps it: snaps just outside, touching.
  assert.deepEqual(U.dockPosFromDrop(290, 400, 310, 400, R, 'v', SIZES).x, ['b', 0]);
  // Pointer inside, dock hanging out: clamped fully inside.
  assert.deepEqual(U.dockPosFromDrop(310, 400, 290, 400, R, 'v', SIZES).x, ['i', 0]);
});

test('dockBoxFromPos: round trip and follows the video', () => {
  const pos = U.dockPosFromDrop(250, 400, 250, 400, R, 'v', SIZES);
  const box = U.dockBoxFromPos(pos, R, SIZES, 1280, 800);
  assert.ok(Math.abs(box.x + box.w / 2 - 250) <= 1 && Math.abs(box.y + box.h / 2 - 400) <= 1, JSON.stringify(box));
  assert.equal(box.inside, false);
  const moved = { left: 500, top: 100, right: 970, bottom: 685, width: 470, height: 585 };
  assert.equal(U.dockBoxFromPos(pos, moved, SIZES, 1280, 800).x, box.x + 200);
  const inside = U.dockBoxFromPos(U.dockPosFromDrop(400, 300, 400, 300, R, 'v', SIZES), R, SIZES, 1280, 800);
  assert.equal(inside.inside, true);
});

test('dockBoxFromPos: stays on screen', () => {
  const pos = { o: 'v', x: ['b', 20], y: ['i', 0.5] };
  const edge = { left: 10, top: 100, right: 480, bottom: 685, width: 470, height: 585 };
  assert.equal(U.dockBoxFromPos(pos, edge, SIZES, 1280, 800).x, 4);
});

test('isDockPos rejects junk', () => {
  assert.equal(U.isDockPos({ o: 'v', x: ['b', 3], y: ['i', 0.2] }), true);
  assert.equal(U.isDockPos({ o: 'z', x: ['b', 3], y: ['i', 0.2] }), false);
  assert.equal(U.isDockPos({ o: 'v', x: ['q', 3], y: ['i', 0.2] }), false);
  assert.equal(U.isDockPos(null), false);
});

test('site list entries', () => {
  const { normalizeHost, hostMatches, hostListed } = U;
  assert.equal(normalizeHost(' https://WWW.Example.com:8080/a/b?x#y '), 'www.example.com');
  assert.equal(normalizeHost('*.example.com'), 'example.com');
  assert.equal(normalizeHost('user@example.com/x'), 'example.com');
  assert.equal(normalizeHost('localhost'), 'localhost');
  for (const bad of ['', '   ', 'not a site', 'a..b', '-a.com', 'a b.com']) assert.equal(normalizeHost(bad), null, bad);
  assert.ok(hostMatches('example.com', 'example.com'));
  assert.ok(hostMatches('example.com', 'www.example.com'));
  assert.ok(!hostMatches('example.com', 'notexample.com'));
  assert.ok(!hostMatches('www.example.com', 'example.com'));
  assert.ok(hostListed(['a.com', 'example.com'], 'm.example.com'));
  assert.ok(!hostListed([], 'example.com'));
  assert.ok(!hostListed(undefined, 'example.com'));
});
