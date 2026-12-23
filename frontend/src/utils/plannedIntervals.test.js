import test from 'node:test';
import assert from 'node:assert/strict';
import { availablePlans, intervalsPayload, intervalType, plannedIntervals } from './plannedIntervals.js';

test('prefers the paired upstream workout over same-day alternatives', () => {
  const ride = { id: 'i42', type: 'VirtualRide', start_date_local: '2026-12-21T10:00:00' };
  const a = { id: -1, sgen_intervals_id: 12, type: 'Ride', start_date_local: '2026-12-21', workout_doc: { steps: [{ duration: 60 }] } };
  const b = { ...a, id: 13, sgen_intervals_id: 13 };
  assert.deepEqual(availablePlans({ ...ride, paired_event_id: 12 }, [a, b]), [a]);
  assert.deepEqual(availablePlans(ride, [a, b]), [a, b]);
  assert.deepEqual(availablePlans({ ...ride, paired_event_id: 99 }, [a, b]), []);
});

test('returns every step, classified by planned intensity', () => {
  const steps = [
    { duration: 2, power: { start: 50, end: 75 }, until_lap_press: true },
    { reps: 2, steps: [
      { duration: 3, power: { value: 110 } },
      { duration: 2, power: { value: 50 } }
    ] },
    { duration: 2, power: { start: 60, end: 40 } }
  ];
  const time = Array.from({ length: 14 }, (_, i) => i);
  assert.deepEqual(plannedIntervals(steps, time), [
    { start_index: 0, end_index: 2, work: false },
    { start_index: 2, end_index: 5, work: true },
    { start_index: 5, end_index: 7, work: false },
    { start_index: 7, end_index: 10, work: true },
    { start_index: 10, end_index: 12, work: false },
    { start_index: 12, end_index: 14, work: false }
  ]);
});

test('follows real timestamps across recording gaps and clips at the end', () => {
  const time = [0, 1, 2, 4, 5, 6];
  assert.deepEqual(plannedIntervals([{ duration: 3, power: { value: 50 } }, { duration: 10, power: { value: 100 } }], time),
    [{ start_index: 0, end_index: 3, work: false }, { start_index: 3, end_index: 6, work: true }]);
});

test('rejects plans that cannot be mapped', () => {
  assert.throws(() => plannedIntervals([{ distance: 500 }], [0, 1]));
  assert.throws(() => plannedIntervals([{ duration: 2, power: { value: 50 } }], [0, 1, 2]));
  assert.throws(() => plannedIntervals([{ duration: 2 }], [0, 2, 1]));
});

const lapPressRide = lapPress => [
  { duration: 600, power: { start: 50, end: 60 }, ...(lapPress ? { until_lap_press: true } : {}) },
  { duration: 480, power: { value: 102 } },
  { duration: 180, power: { value: 51 } },
  { duration: 480, power: { value: 102 } },
  { duration: 180, power: { value: 51 } },
  { duration: 480, power: { value: 102 } },
  { duration: 180, power: { value: 51 } },
  { duration: 600, power: { start: 60, end: 50 } }
];

function rideRecording(shift) {
  const time = Array.from({ length: 3300 }, (_, i) => i);
  const watts = new Array(time.length).fill(100);
  for (const nominalStart of [600, 1260, 1920]) {
    for (let t = nominalStart + shift; t < nominalStart + shift + 480; t++) {
      if (t >= 0 && t < time.length) watts[t] = 300;
    }
  }
  return { time, watts };
}

test('aligns until-lap-press workouts with the recorded power', () => {
  for (const shift of [700, 86, -80, 0]) {
    const { time, watts } = rideRecording(shift);
    const rows = plannedIntervals(lapPressRide(true), time, watts);
    assert.deepEqual(
      rows.filter(r => r.work).map(r => r.start_index),
      [600, 1260, 1920].map(start => start + shift)
    );
    assert.equal(rows[0].end_index, 600 + shift);
  }
});

test('does not shift fixed-duration workouts', () => {
  const { time, watts } = rideRecording(86);
  const rows = plannedIntervals(lapPressRide(false), time, watts);
  assert.deepEqual(rows.filter(r => r.work).map(r => r.start_index), [600, 1260, 1920]);
});

test('labels back-to-back recovery steps so Intervals keeps their boundaries', () => {
  const rows = [
    { start_index: 0, end_index: 3, work: false },
    { start_index: 3, end_index: 6, work: false },
    { start_index: 6, end_index: 9, work: true },
    { start_index: 9, end_index: 12, work: false }
  ];
  const payload = intervalsPayload(rows);
  assert.deepEqual(payload, [
    { start_index: 3, end_index: 6, type: 'WORK', label: 'Recovery' },
    { start_index: 6, end_index: 9, type: 'WORK' }
  ]);
  assert.deepEqual(payload.map(intervalType), ['RECOVERY', 'WORK']);
  assert.equal(intervalType({ type: 'RECOVERY' }), 'RECOVERY');
});
