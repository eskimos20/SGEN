/**
 * SessionRecorder — turns a finished ErgSession's 1 Hz samples into
 * the payload posted to the backend for saving + Intervals upload.
 *
 * Computes the summary metrics server-side would otherwise need to
 * derive again: moving time, avg/normalized power, TSS vs indoor FTP.
 */

import { WORK_PCT_FTP } from '../../utils/workThreshold';

export class SessionRecorder {
  /**
   * @param {Object} meta { name, description, sportType: 'bike' }
   */
  constructor(meta) {
    this.meta = meta;
    this.startedAt = new Date();
    this.samples = [];
  }

  add(sample) { this.samples.push(sample); }

  /** Bulk-load the session's samples when it ends. */
  finalize(samples) { this.samples = samples; return this; }

  get movingTimeSec() {
    return this.samples.filter((s) => (s.power ?? 0) > 0 || (s.cadence ?? 0) > 0).length;
  }

  get avgPower() {
    const p = this.samples.map((s) => s.power ?? 0).filter((w) => w > 0);
    return p.length ? Math.round(p.reduce((a, b) => a + b, 0) / p.length) : 0;
  }

  /** 30 s rolling average to the 4th power — Coggan NP. */
  get normalizedPower() {
    const p = this.samples.map((s) => s.power ?? 0);
    if (p.length < 30) return this.avgPower;
    let sum4 = 0, count = 0;
    for (let i = 29; i < p.length; i++) {
      let w = 0;
      for (let j = i - 29; j <= i; j++) w += p[j];
      const avg = w / 30;
      sum4 += avg ** 4;
      count++;
    }
    return Math.round((sum4 / count) ** 0.25);
  }

  get avgCadence() {
    const c = this.samples.map((s) => s.cadence ?? 0).filter((v) => v > 0);
    return c.length ? Math.round(c.reduce((a, b) => a + b, 0) / c.length) : 0;
  }

  get avgHr() {
    const h = this.samples.map((s) => s.hr ?? 0).filter((v) => v > 0);
    return h.length ? Math.round(h.reduce((a, b) => a + b, 0) / h.length) : 0;
  }

  get workKj() {
    return Math.round(this.samples.reduce((a, s) => a + (s.power ?? 0), 0) / 1000);
  }

  /** TSS = duration×NP×IF / (FTP×3600) ×100 — classic definition. */
  tss(ftp) {
    const np = this.normalizedPower;
    if (!ftp || !np) return 0;
    const intensity = np / ftp;
    return Math.round((this.movingTimeSec * np * intensity) / (ftp * 3600) * 100);
  }

  /**
   * JSON payload for POST /api/workout/sessions — samples are the
   * 1 Hz recording the backend turns into a FIT/activity row.
   * `extra` carries the rider-entered fields: description, rpe, feel.
   * `segments` are the workout timeline boundaries so the backend can
   * emit one TCX lap per interval (Intervals renders them as bars).
   */
  toPayload(ftp, extra = {}, segments = []) {
    return {
      name: extra.name || this.meta.name,
      description: extra.description ?? '',
      rpe: extra.rpe ?? null,
      feel: extra.feel ?? null,
      sportType: this.meta.sportType || 'bike',
      startedAt: this.startedAt.toISOString(),
      movingTimeSec: this.movingTimeSec,
      avgPower: this.avgPower,
      normalizedPower: this.normalizedPower,
      avgCadence: this.avgCadence,
      avgHr: this.avgHr,
      workKj: this.workKj,
      tss: this.tss(ftp),
      ftp,
      segments: segments.map((s) => {
        const avgPct = Math.round((s.startPct + s.endPct) / 2);
        const durSec = s.endSec - s.startSec;
        // ZWO steps rarely carry text — label intervals so the Intervals
        // interval table reads "15s @ 100%" instead of a bare type name.
        const label = s.label || `${durSec >= 60 ? `${Math.round(durSec / 60)}min` : `${durSec}s`} @ ${avgPct}%`;
        return {
          startSec: s.startSec,
          endSec: s.endSec,
          label,
          type: avgPct >= WORK_PCT_FTP ? 'WORK' : 'RECOVERY',
        };
      }),
      samples: this.samples,
    };
  }
}
