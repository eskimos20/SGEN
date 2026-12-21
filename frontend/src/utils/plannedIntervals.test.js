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

test('maps timed repeats to exclusive sample indices without copying target watts', () => {
  const steps = [{ reps: 2, steps: [
    { duration: 3, power: { value: 110 } },
    { duration: 2, power: { value: 50 } }
  ] }];
  const time = [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11];
  assert.deepEqual(plannedIntervals(steps, time, 2), [
    { start_index: 2, end_index: 4, type: 'WORK' },
    { start_index: 4, end_index: 6, type: 'RECOVERY' },
    { start_index: 6, end_index: 9, type: 'WORK' },
    { start_index: 9, end_index: 11, type: 'RECOVERY' }
  ]);
});

test('rejects unsupported or incomplete plans rather than saving partial boundaries', () => {
  assert.throws(() => plannedIntervals([{ distance: 500 }], [0, 1]));
  assert.throws(() => plannedIntervals([{ duration: 2 }, { duration: 3 }], [0, 1, 2]));
  assert.throws(() => plannedIntervals([{ duration: 2 }], [0, 2, 1]));
});
