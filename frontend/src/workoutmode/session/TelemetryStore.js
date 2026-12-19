/**
 * Latest-value telemetry store — every device writes into one
 * snapshot that the UI reads at render cadence. Mirrors the shape of
 * GearLink's TelemetryReducer output.
 */

export class TelemetryStore extends EventTarget {
  constructor() {
    super();
    this.state = {
      powerWatts: null,
      cadenceRpm: null,
      speedKmh: null,
      heartRate: null,
      distanceMeters: null,
      resistance: null,
      /** ErgSession-set fields, kept separate from device reports. */
      targetWatts: null,
      ergBiasWatts: 0,
    };
    this.samples = []; // 1 Hz ride recording — {t, power, cadence, hr, speed}
  }

  /** Merge partial metrics from any device. */
  update(patch) {
    Object.assign(this.state, patch);
    this.dispatchEvent(new CustomEvent('telemetry', { detail: this.state }));
  }

  /** Append a 1 Hz ride sample (called by ErgSession). */
  recordSample(sample) {
    this.samples.push(sample);
  }

  reset() {
    this.state = {
      powerWatts: null, cadenceRpm: null, speedKmh: null, heartRate: null,
      distanceMeters: null, resistance: null, targetWatts: null, ergBiasWatts: 0,
    };
    this.samples = [];
    this.dispatchEvent(new CustomEvent('telemetry', { detail: this.state }));
  }
}
