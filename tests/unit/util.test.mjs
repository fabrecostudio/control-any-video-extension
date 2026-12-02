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
