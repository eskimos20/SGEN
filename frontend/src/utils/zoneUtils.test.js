import test from 'node:test';
import assert from 'node:assert/strict';
import { isIndoorActivity, getEffectiveFtp, parsePowerZones, parseHrZones } from './zoneUtils.js';

test('isIndoorActivity detects trainer and indoor flags', () => {
  assert.equal(isIndoorActivity({ trainer: true }), true);
  assert.equal(isIndoorActivity({ indoor: true }), true);
  assert.equal(isIndoorActivity({ trainer: false }), false);
  assert.equal(isIndoorActivity(null), false);
  assert.equal(isIndoorActivity({}), false);
});

test('isIndoorActivity treats Virtual types as indoor regardless of flags', () => {
  assert.equal(isIndoorActivity({ type: 'VirtualRide' }), true);
  assert.equal(isIndoorActivity({ type: 'VirtualRun' }), true);
  assert.equal(isIndoorActivity({ type: 'Ride' }), false);
});

test('getEffectiveFtp prefers indoor ftp for indoor workouts', () => {
  const setting = { ftp: 280, indoor_ftp: 260 };
  assert.equal(getEffectiveFtp(setting, true), 260);
  assert.equal(getEffectiveFtp(setting, false), 280);
});

test('getEffectiveFtp falls back to regular ftp when no indoor value', () => {
  assert.equal(getEffectiveFtp({ ftp: 280 }, true), 280);
  assert.equal(getEffectiveFtp({ ftp: 280, indoor_ftp: 0 }, true), 280);
  assert.equal(getEffectiveFtp(null, true), 0);
});

test('parsePowerZones converts upper bounds to min/max ranges', () => {
  const zones = parsePowerZones([55, 75, 90, 105, 120, 150, 999]);
  assert.equal(zones[0].min, 0);
  assert.equal(zones[0].max, 55);
  assert.equal(zones[1].min, 56, 'each zone starts one above the previous upper bound');
  assert.equal(zones[1].max, 75);
  assert.equal(zones[6].max, 200, 'the 999 sentinel becomes the open-ended top zone');
  assert.equal(zones.length, 7);
});

test('parsePowerZones returns defaults for missing input', () => {
  const zones = parsePowerZones(null);
  assert.equal(zones.length, 7);
  assert.equal(zones[0].max, 55);
  assert.deepEqual(parsePowerZones([55]), zones, 'single-entry arrays are not parseable');
});

test('parsePowerZones respects custom athlete boundaries', () => {
  const zones = parsePowerZones([50, 70, 88, 100, 115, 140]);
  assert.equal(zones[3].max, 100, 'custom Z4 ceiling honored');
  assert.equal(zones.length, 6);
});

test('parseHrZones mirrors power zone parsing with higher cap', () => {
  const zones = parseHrZones([68, 83, 94, 105, 999]);
  assert.equal(zones[0].max, 68);
  assert.equal(zones[4].max, 220, 'HR top zone caps at 220');
  assert.equal(parseHrZones(undefined).length, 5, 'defaults have 5 HR zones');
});
