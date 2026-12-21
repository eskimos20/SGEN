export function availablePlans(activity, events) {
  const pairedId = activity.paired_event_id;
  const plans = events.filter(e => e.workout_doc?.steps?.length && e.id != null);
  const paired = plans.filter(e =>
    (pairedId != null && [e.id, e.sgen_intervals_id].some(id => String(id) === String(pairedId))) ||
    (e.paired_activity_id != null && String(e.paired_activity_id) === String(activity.id)));
  if (paired.length || pairedId != null) return paired;

  const day = activity.start_date_local?.slice(0, 10);
  const sport = type => type === 'VirtualRide' ? 'Ride' : type;
  return plans.filter(e => day && e.start_date_local?.slice(0, 10) === day &&
    !e.paired_activity_id && sport(e.type) === sport(activity.type));
}

// Same WORK threshold as Workout Mode's SessionRecorder.
const WORK_PCT = 76;

function isWork(step) {
  const role = String(step.intensity || step.type || '').toLowerCase();
  if (/^(rest|recovery|warm[ -]?up|cool[ -]?down)/.test(role) || step.until_lap_press) return false;
  if (/^(work|active|interval)/.test(role)) return true;
  const target = step.power || step.pace || step.hr;
  if (!target) return true;
  const pct = target.value != null ? Number(target.value)
    : (Number(target.start) + Number(target.end)) / 2;
  return !Number.isFinite(pct) || pct >= WORK_PCT;
}

/**
 * Lay the planned workout's step durations over the recording and return
 * every step as a [start_index, end_index) sample range flagged work or
 * recovery. Only timing comes from the plan — the recorded power/HR is
 * never touched.
 */
export function plannedIntervals(steps, time) {
  if (!time.length || time.some((t, i) => !Number.isFinite(t) || (i && t < time[i - 1]))) {
    throw new Error('The recording has no usable timestamps.');
  }
  const rows = [];
  let boundary = time[0];
  let index = 0;
  let count = 0;

  function expand(group, depth = 0) {
    if (!Array.isArray(group) || !group.length || depth > 8) throw new Error('Invalid workout structure.');
    for (const step of group) {
      if (step.steps) {
        const reps = Number(step.reps ?? 1);
        if (!Number.isInteger(reps) || reps < 1 || reps > 1000) throw new Error('Invalid repeat count.');
        for (let i = 0; i < reps; i++) expand(step.steps, depth + 1);
        continue;
      }
      const duration = Number(step.duration);
      if (!Number.isFinite(duration) || duration <= 0 || ++count > 2000) {
        throw new Error('Only time-based workouts are supported.');
      }
      if (index >= time.length) return;
      const start = index;
      boundary += duration;
      // Half-open sample ranges, matching Intervals.icu's end_index.
      while (index < time.length && time[index] < boundary) index++;
      if (index > start) rows.push({ start_index: start, end_index: index, work: isWork(step) });
    }
  }
  expand(steps);
  if (!rows.some(r => r.work)) throw new Error('The planned workout has no work intervals inside this recording.');
  return rows;
}

// Intervals.icu stores every submitted interval as WORK and merges all
// uncovered time into one RECOVERY row, so back-to-back recovery steps
// would collapse. The first recovery step of a run stays uncovered (a real
// RECOVERY row); the rest are sent with this label and read back as
// recovery via intervalType.
export const RECOVERY_LABEL = 'Recovery';

export function intervalsPayload(rows) {
  return rows.filter((r, i) => r.work || (i > 0 && !rows[i - 1].work)).map(r => ({
    start_index: r.start_index,
    end_index: r.end_index,
    type: 'WORK',
    ...(r.work ? {} : { label: RECOVERY_LABEL })
  }));
}

export function intervalType(interval) {
  return interval?.type === 'WORK' && interval.label === RECOVERY_LABEL ? 'RECOVERY' : interval?.type;
}
