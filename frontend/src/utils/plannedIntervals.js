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

export function plannedIntervals(steps, time, offset = 0) {
  if (!Number.isInteger(offset) || offset < 0 || !time.length ||
      time.some((t, i) => !Number.isFinite(t) || (i && t < time[i - 1]))) {
    throw new Error('Check the recording timestamps and start offset.');
  }
  const rows = [];
  let boundary = time[0] + offset;
  let index = 0;
  while (index < time.length && time[index] < boundary) index++;

  function expand(group, depth = 0) {
    if (!Array.isArray(group) || !group.length || depth > 8) throw new Error('Invalid workout structure.');
    for (const [position, step] of group.entries()) {
      if (step.steps) {
        const reps = Number(step.reps ?? 1);
        if (!Number.isInteger(reps) || reps < 1 || reps > 1000) throw new Error('Invalid repeat count.');
        for (let i = 0; i < reps; i++) expand(step.steps, depth + 1);
        continue;
      }
      const duration = Number(step.duration);
      if (!Number.isFinite(duration) || duration <= 0 || rows.length >= 2000) {
        throw new Error('Only timed workouts with up to 2,000 steps are supported.');
      }
      const start = index;
      boundary += duration;
      // Intervals.icu uses half-open sample ranges, not elapsed seconds.
      while (index < time.length && time[index] < boundary) index++;
      if (index === start || boundary > time.at(-1) + 1) {
        throw new Error('The workout does not fit the recording. Check the plan, start offset and recording gaps.');
      }
      const role = String(step.intensity || step.type || step.text || '').toLowerCase();
      const recovery = /^(rest|recovery|warm[ -]?up|cool[ -]?down|easy)\b/.test(role) ||
        (!/^(work|active|interval|steady)\b/.test(role) &&
          (step.until_lap_press || (depth > 0 && group.length === 2 && position === 1)));
      rows.push({ start_index: start, end_index: index, type: recovery ? 'RECOVERY' : 'WORK' });
    }
  }
  expand(steps);
  return rows;
}
