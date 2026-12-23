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

function flattenSteps(steps) {
  const out = [];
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
      out.push({
        duration,
        work: isWork(step),
        untilLapPress: !!step.until_lap_press
      });
    }
  }

  expand(steps);
  return out;
}

function lowerBound(values, target) {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (values[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function makeSeries(time, values) {
  if (!Array.isArray(values)) return null;
  const n = Math.min(time.length, values.length);
  if (n < 2) return null;
  const sums = new Array(n + 1).fill(0);
  const counts = new Array(n + 1).fill(0);
  for (let i = 0; i < n; i++) {
    const raw = values[i];
    const value = raw == null ? NaN : Number(raw);
    const valid = Number.isFinite(value);
    sums[i + 1] = sums[i] + (valid ? value : 0);
    counts[i + 1] = counts[i] + (valid ? 1 : 0);
  }
  return { sums, counts, n };
}

function rangeStats(series, time, start, end) {
  const from = Math.min(lowerBound(time, start), series.n);
  const to = Math.min(lowerBound(time, end), series.n);
  const count = series.counts[to] - series.counts[from];
  if (!count) return null;
  return { sum: series.sums[to] - series.sums[from], count };
}

function windowsAverage(time, series, windows, shift) {
  const t0 = time[0];
  const tEnd = time[time.length - 1] + 1;
  let sum = 0;
  let count = 0;
  let covered = 0;
  let total = 0;

  for (const window of windows) {
    const start = t0 + window.start + shift;
    const end = t0 + window.end + shift;
    const stats = rangeStats(series, time, start, end);
    if (stats) {
      sum += stats.sum;
      count += stats.count;
    }
    total += window.end - window.start;
    covered += Math.max(0, Math.min(end, tEnd) - Math.max(start, t0));
  }

  return {
    average: count ? sum / count : null,
    coverage: total ? covered / total : 0
  };
}

function shiftedWindows(flat) {
  const work = [];
  const recovery = [];
  let seenLapPress = false;
  let position = 0;

  for (const step of flat) {
    const start = position;
    position += step.duration;
    if (step.untilLapPress) {
      seenLapPress = true;
      continue;
    }
    if (!seenLapPress) continue;
    (step.work ? work : recovery).push({ start, end: position });
  }
  return { work, recovery };
}

/**
 * until_lap_press steps have a nominal duration in the workout, but outdoors
 * the rider presses lap when they reach the place where the workout should
 * start. Estimate that real offset by finding the whole-workout shift with
 * the strongest contrast between planned work and recovery time. The flexible
 * step can shrink to zero or grow by at most 30 minutes (and never beyond the
 * end of the recording).
 */
function estimateLapPressShift(flat, time, values) {
  if (!flat.some(s => s.untilLapPress)) return 0;
  const series = makeSeries(time, values);
  if (!series) return 0;
  const { work, recovery } = shiftedWindows(flat);
  if (!work.length) return 0;

  const scoreAt = shift => {
    const workStats = windowsAverage(time, series, work, shift);
    if (workStats.average == null || workStats.coverage < 0.5) return null;
    if (!recovery.length) return workStats.average;
    const recoveryStats = windowsAverage(time, series, recovery, shift);
    if (recoveryStats.average == null || recoveryStats.coverage <= 0.2) return null;
    return workStats.average - recoveryStats.average;
  };

  const zero = scoreAt(0);
  if (zero == null) return 0;
  const lapPressStep = flat.find(s => s.untilLapPress);
  const firstWork = work[0];
  const firstWorkNeeded = Math.min(120, firstWork.end - firstWork.start);
  const recordingDuration = time[time.length - 1] - time[0];
  const minShift = -Math.max(0, Math.floor(lapPressStep.duration) - 1);
  const maxUsableShift = Math.floor(recordingDuration - firstWork.start - firstWorkNeeded);
  const maxShift = Math.max(0, Math.min(1800, maxUsableShift));
  let bestShift = 0;
  let bestScore = zero;
  for (let shift = minShift; shift <= maxShift; shift++) {
    if (!shift) continue;
    const score = scoreAt(shift);
    // A small epsilon keeps zero preferred over noisy ties.
    if (score != null && score > bestScore + 0.01) {
      bestScore = score;
      bestShift = shift;
    }
  }

  const improvement = bestScore - zero;
  const required = Math.max(3, Math.abs(zero) * 0.05);
  return improvement >= required ? bestShift : 0;
}

/**
 * Lay the planned workout's step durations over the recording and return
 * every step as a [start_index, end_index) sample range flagged work or
 * recovery. Only timing comes from the plan — the recorded power/HR is
 * never touched. When values are supplied they are used solely to align
 * until-lap-press steps with the recording.
 */
export function plannedIntervals(steps, time, values = null) {
  if (!time.length || time.some((t, i) => !Number.isFinite(t) || (i && t < time[i - 1]))) {
    throw new Error('The recording has no usable timestamps.');
  }
  const flat = flattenSteps(steps);
  const lapPressShift = estimateLapPressShift(flat, time, values);
  const rows = [];
  let boundary = time[0];
  let index = 0;
  let lapPressAdjusted = false;

  for (const step of flat) {
    if (index >= time.length) break;
    const start = index;
    let duration = step.duration;
    if (step.untilLapPress && !lapPressAdjusted) {
      duration = Math.max(0, duration + lapPressShift);
      lapPressAdjusted = true;
    }
    boundary += duration;
    // Half-open sample ranges, matching Intervals.icu's end_index.
    while (index < time.length && time[index] < boundary) index++;
    if (index > start) rows.push({ start_index: start, end_index: index, work: step.work });
  }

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
