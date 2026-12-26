// Run with:  npm run test:utils
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCrashReport, describeCrash, busyMarkerIsFresh, REPORT_MAX, BUSY_MAX_AGE_MS, type CrashRecord } from '../crashReport.ts';

const info = { appVersion: '2.0.0', platform: 'android' };
const jsError: CrashRecord = { kind: 'js-error', at: '2026-12-22T10:00:00Z', screen: '/community', activity: 'posting with 1 photo', message: "TypeError: Cannot read property 'map' of undefined", stack: 'at render (a.js:1:1)\nat foo (b.js:2:2)', fatal: true };

test('a report names the time, version, screen, activity and error', () => {
  const text = formatCrashReport(jsError, info);
  for (const part of ['2026-12-22T10:00:00Z', '2.0.0 (android)', 'Screen: /community', 'Doing: posting with 1 photo', "Cannot read property 'map'", 'Stack:', 'at render']) assert.ok(text.includes(part), part);
});

test('a close with no error says so honestly, and mentions memory as a possibility', () => {
  const text = formatCrashReport({ kind: 'closed-while-busy', at: '2026-12-22T10:00:00Z', activity: 'choosing a photo' }, info);
  assert.ok(text.includes('no error recorded'));
  assert.ok(text.includes('out of memory'));
  assert.equal(text.includes('Stack:'), false);
});

test('a report always fits what the server accepts, however long the stack', () => {
  const huge: CrashRecord = { ...jsError, message: 'x'.repeat(5000), stack: Array.from({ length: 500 }, (_, i) => `at frame${i} (${'f'.repeat(400)}.js:1:1)`).join('\n') };
  const text = formatCrashReport(huge, info);
  assert.ok(text.length <= REPORT_MAX);
  assert.ok(text.length >= 10, 'long enough for the server to accept');
});

test('missing fields are shown as unknown rather than crashing the reporter', () => {
  const text = formatCrashReport({ kind: 'js-error', at: 'now' }, info);
  assert.ok(text.includes('Screen: unknown'));
  assert.ok(text.includes('Doing: unknown'));
});

test('the person is told in plain words what happened', () => {
  assert.equal(describeCrash({ kind: 'closed-while-busy', at: 'x', activity: 'posting with 2 photos' }), 'UniLink closed while posting with 2 photos.');
  assert.equal(describeCrash({ kind: 'js-error', at: 'x' }), 'UniLink hit an error.');
});

test('only a recent busy marker counts as a possible crash', () => {
  const now = Date.parse('2026-12-22T10:10:00Z');
  assert.equal(busyMarkerIsFresh('2026-12-22T10:05:00Z', now), true);
  assert.equal(busyMarkerIsFresh('2026-12-22T09:00:00Z', now), false);
  assert.equal(busyMarkerIsFresh('2026-12-22T10:20:00Z', now), false, 'from the future: ignore');
  assert.equal(busyMarkerIsFresh(undefined, now), false);
  assert.equal(busyMarkerIsFresh('garbage', now), false);
  assert.equal(BUSY_MAX_AGE_MS, 600000);
});
