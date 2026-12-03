// Property-based tests: random inputs (what users type, what pages report) must never
// crash the helpers or produce NaN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { load, plain } from './load.mjs';

const U = plain(load(['util.js']).__cavUtil);
const video = (o = {}) => ({ currentTime: 0, duration: 120, seekable: { length: 0 }, ...o });
const anyNumber = fc.oneof(fc.double(), fc.integer(), fc.constantFrom(NaN, Infinity, -Infinity, -0));
const timeText = fc.stringMatching(/^[+-]?\s*[0-9:.,hmsin% ]{0,12}$/);

test('fmt always returns m:ss, h:mm:ss or --:--', () => {
  const plausible = fc.oneof(fc.double({ min: -1e12, max: 1e12 }), fc.constantFrom(NaN, Infinity, -Infinity, -0));
  fc.assert(fc.property(plausible, (t) => {
    assert.match(U.fmt(t), /^(--:--|\d+:\d{2}|\d+:\d{2}:\d{2})$/);
  }));
});

test('parseTime reads back what fmt writes', () => {
  fc.assert(fc.property(fc.integer({ min: 0, max: 10 * 3600 }), (t) => {
    assert.equal(U.parseTime(U.fmt(t), video()), t);
  }));
});

test('parseTime never throws and returns null or a number, never NaN', () => {
  const v = fc.record({
    currentTime: fc.double({ min: 0, max: 1e7, noNaN: true }),
    duration: anyNumber,
    seekable: fc.constant({ length: 0 }),
  });
  fc.assert(fc.property(fc.oneof(fc.string(), timeText), v, (text, vid) => {
    const r = U.parseTime(text, vid);
    assert.ok(r === null || (typeof r === 'number' && !Number.isNaN(r)), `${JSON.stringify(text)} → ${r}`);
  }));
});

test('stepRate moves to a neighbouring step in the right direction', () => {
  fc.assert(fc.property(fc.constantFrom(...U.RATE_STEPS), fc.constantFrom(1, -1), (rate, dir) => {
    const next = U.stepRate(rate, dir);
    assert.ok(U.RATE_STEPS.includes(next));
    if (dir > 0) assert.ok(next >= rate); else assert.ok(next <= rate);
  }));
});

test('goTime: digit boxes give a non-negative time or a named error', () => {
  const box = fc.stringMatching(/^\d{0,2}$/);
  fc.assert(fc.property(box, box, box, fc.boolean(), (h, m, s, withHours) => {
    const r = U.goTime({ h, m, s }, withHours);
    if (r.error) assert.ok(['empty', 'range'].includes(r.error));
    else assert.ok(Number.isFinite(r.time) && r.time >= 0);
  }));
});

test('onlyDigits keeps only digits, up to max', () => {
  fc.assert(fc.property(fc.string(), fc.integer({ min: 0, max: 6 }), (value, max) => {
    const out = U.onlyDigits(value, max);
    assert.match(out, /^\d*$/);
    assert.ok(out.length <= max);
  }));
});
