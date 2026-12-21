import test from 'node:test';
import assert from 'node:assert/strict';
import { availablePlans, plannedIntervals } from './plannedIntervals.js';

test('prefers the paired upstream workout over same-day alternatives', () => {
  const ride = { id: 'i42', type: 'VirtualRide', start_date_local: '2026-12-21T10:00:00' };
  const a = { id: -1, sgen_intervals_id: 12, type: 'Ride', start_date_local: '2026-12-21', workout_doc: { steps: [{ duration: 60 }] } };
  const b = { ...a, id: 13, sgen_intervals_id: 13 };
  assert.deepEqual(availablePlans({ ...ride, paired_event_id: 12 }, [a, b]), [a]);
  assert.deepEqual(availablePlans(ride, [a, b]), [a, b]);
  assert.deepEqual(availablePlans({ ...ride, paired_event_id: 99 }, [a, b]), []);
});

test('returns only work steps, classified by planned intensity', () => {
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
    { start_index: 2, end_index: 5 },
    { start_index: 7, end_index: 10 }
  ]);
});

test('follows real timestamps across recording gaps and clips at the end', () => {
  const time = [0, 1, 2, 4, 5, 6];
  assert.deepEqual(plannedIntervals([{ duration: 3, power: { value: 50 } }, { duration: 10, power: { value: 100 } }], time),
    [{ start_index: 3, end_index: 6 }]);
});

test('rejects plans that cannot be mapped', () => {
  assert.throws(() => plannedIntervals([{ distance: 500 }], [0, 1]));
  assert.throws(() => plannedIntervals([{ duration: 2, power: { value: 50 } }], [0, 1, 2]));
  assert.throws(() => plannedIntervals([{ duration: 2 }], [0, 2, 1]));
});
