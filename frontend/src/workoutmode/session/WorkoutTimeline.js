/**
 * Workout timeline — expands a workout_doc's (possibly nested) step
 * tree into a flat, time-indexed list of segments, each with a
 * start/end power in %FTP resolved to watts against the indoor FTP.
 *
 * Segment shape consumed by ErgSession + the graph:
 *   { startSec, endSec, startWatts, endWatts, isRamp, label, cadence? }
 */

/** Zone color mapping (Intervals-style) — pure function for both the
 *  graph and UI badges. */
export function zoneColor(ftpPercent) {
  if (ftpPercent < 55) return { zone: 'Z1', color: '#9ca3af' };      // Recovery — gray
  if (ftpPercent < 76) return { zone: 'Z2', color: '#3b82f6' };      // Endurance — blue
  if (ftpPercent < 88) return { zone: 'Z3', color: '#22c55e' };      // Tempo — green
  if (ftpPercent < 95) return { zone: 'Z4', color: '#eab308' };      // SweetSpot — yellow
  if (ftpPercent < 106) return { zone: 'Z5', color: '#f97316' };     // Threshold — orange
  if (ftpPercent < 121) return { zone: 'Z6', color: '#ef4444' };     // VO2 — red
  return { zone: 'Z7', color: '#991b1b' };                           // Anaerobic — dark red
}

/** Normalize a step's power spec into {startPct, endPct} of FTP. */
function powerRange(step) {
  const p = step.power;
  if (!p) return { startPct: 0, endPct: 0 };
  if (p.value != null) return { startPct: p.value, endPct: p.value };
  if (p.start != null && p.end != null) return { startPct: p.start, endPct: p.end };
  return { startPct: 0, endPct: 0 };
}

/** Flatten nested workout steps — reps expanded, groups unrolled.
 *  Same semantics as workoutUtils.flattenSteps. */
function flatten(steps) {
  const out = [];
  for (const step of steps || []) {
    if (step.steps?.length) {
      for (let i = 0; i < (step.reps || 1); i++) out.push(...flatten(step.steps));
    } else if (step.reps > 1 && step.duration) {
      for (let i = 0; i < step.reps; i++) out.push({ ...step, reps: 1 });
    } else {
      out.push(step);
    }
  }
  return out;
}

export class WorkoutTimeline {
  /**
   * @param {Array} steps workout_doc.steps
   * @param {number} ftpWatts effective FTP (indoor FTP when present)
   */
  constructor(steps, ftpWatts) {
    this.ftp = ftpWatts;
    this.segments = [];
    let t = 0;
    for (const step of flatten(steps)) {
      const dur = Math.round(step.duration || 0);
      if (dur <= 0) continue;
      const { startPct, endPct } = powerRange(step);
      const isRamp = Math.abs(endPct - startPct) > 0.5;
      const label = step.text || step.name || step.description || '';
      this.segments.push({
        startSec: t,
        endSec: t + dur,
        duration: dur,
        startWatts: Math.round((startPct / 100) * ftpWatts),
        endWatts: Math.round((endPct / 100) * ftpWatts),
        startPct,
        endPct,
        isRamp,
        label,
        cadence: step.cadence ?? null,
        freeRide: !!step.free_ride,
      });
      t += dur;
    }
    this.totalSec = t;
  }

  /** Which segment is active at elapsedSec, plus offset into it. */
  segmentAt(elapsedSec) {
    const i = this.segments.findIndex((s) => elapsedSec < s.endSec);
    if (i < 0) return null;
    const s = this.segments[i];
    return { index: i, segment: s, offsetSec: elapsedSec - s.startSec };
  }

  /** Instantaneous target watts at a given second (ramps interpolated). */
  targetAt(elapsedSec) {
    const hit = this.segmentAt(elapsedSec);
    if (!hit) return null;
    const { segment: s, offsetSec } = hit;
    if (!s.isRamp) return s.startWatts;
    const f = offsetSec / s.duration;
    return Math.round(s.startWatts + (s.endWatts - s.startWatts) * f);
  }
}
