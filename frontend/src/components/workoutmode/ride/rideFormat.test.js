import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmt, segLabel, segWatts } from './rideFormat.js';

test('fmt renders mm:ss below an hour', () => {
  assert.equal(fmt(0), '0:00');
  assert.equal(fmt(65), '1:05');
  assert.equal(fmt(599), '9:59');
});

test('fmt renders h:mm:ss at an hour and beyond', () => {
  assert.equal(fmt(3600), '1:00:00');
  assert.equal(fmt(3661), '1:01:01');
  assert.equal(fmt(36000), '10:00:00');
});

test('segLabel prefers the explicit label', () => {
  assert.equal(segLabel({ label: 'Threshold', startPct: 100 }), 'Threshold');
});

test('segLabel renders ramps and steady steps', () => {
  assert.equal(segLabel({ isRamp: true, startPct: 50, endPct: 100 }), 'Ramp 50→100%');
  assert.equal(segLabel({ startPct: 95 }), '95% FTP');
});

test('segWatts applies bias only to steps not yet ridden', () => {
  const step = { startPct: 100, endPct: 100 };
  // Active/upcoming steps (index >= segIdx) carry the bias.
  assert.equal(segWatts(step, 2, 1, 10, 200), 210);
  // Already-ridden steps (index < segIdx) ignore it.
  assert.equal(segWatts(step, 0, 1, 10, 200), 200);
});

test('segWatts averages ramp endpoints and defaults ftp to 200', () => {
  assert.equal(segWatts({ startPct: 50, endPct: 100 }, 0, 0, 0, null), 150);
});
