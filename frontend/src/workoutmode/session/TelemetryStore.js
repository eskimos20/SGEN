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
      /** Whole-ride running averages, refreshed per sample. */
      avgPowerWatts: null,
      avgHeartRate: null,
      avgCadenceRpm: null,
      /** Whole-ride maxima, refreshed per sample. */
      maxPowerWatts: null,
      maxHeartRate: null,
      maxCadenceRpm: null,
      /** Timestamp of the last device-reported power/cadence — the
       *  ride clock ignores metrics older than a few seconds so stale
       *  values can't fake pedaling. */
      lastMetricsMs: 0,
    };
    this.samples = []; // 1 Hz ride recording — {t, power, cadence, hr, speed}
    this.#powerSum = 0;
    this.#powerN = 0;
    this.#hrSum = 0;
    this.#hrN = 0;
    this.#cadSum = 0;
    this.#cadN = 0;
  }

  #powerSum; #powerN; #hrSum; #hrN; #cadSum; #cadN; #distMeters = 0;

  /** Merge partial metrics from any device. */
  update(patch) {
    Object.assign(this.state, patch);
    if ('powerWatts' in patch || 'cadenceRpm' in patch) {
      this.state.lastMetricsMs = Date.now();
    }
    this.dispatchEvent(new CustomEvent('telemetry', { detail: this.state }));
  }

  /** Append a 1 Hz ride sample (called by ErgSession). Running
   *  averages are folded into the state so the ride screen can show
   *  live whole-ride figures without re-walking the array. */
  recordSample(sample) {
    this.samples.push(sample);
    if ((sample.power ?? 0) > 0) {
      this.#powerSum += sample.power;
      this.#powerN += 1;
      this.state.avgPowerWatts = Math.round(this.#powerSum / this.#powerN);
      this.state.maxPowerWatts = Math.max(this.state.maxPowerWatts ?? 0, Math.round(sample.power));
    }
    if ((sample.hr ?? 0) > 0) {
      this.#hrSum += sample.hr;
      this.#hrN += 1;
      this.state.avgHeartRate = Math.round(this.#hrSum / this.#hrN);
      this.state.maxHeartRate = Math.max(this.state.maxHeartRate ?? 0, Math.round(sample.hr));
    }
    if ((sample.cadence ?? 0) > 0) {
      this.#cadSum += sample.cadence;
      this.#cadN += 1;
      this.state.avgCadenceRpm = Math.round(this.#cadSum / this.#cadN);
      this.state.maxCadenceRpm = Math.max(this.state.maxCadenceRpm ?? 0, Math.round(sample.cadence));
    }
    // Distance: integrate speed (km/h → m/s × 1 s sample). Only fills
    // state when the trainer itself never reports a distance — a real
    // device counter wins whenever it exists.
    if ((sample.speed ?? 0) > 0) {
      this.#distMeters += (sample.speed ?? 0) / 3.6;
      if (!this.state.distanceMeters) {
        this.state.distanceMeters = Math.round(this.#distMeters);
      }
    }
  }

  reset() {
    this.state = {
      powerWatts: null, cadenceRpm: null, speedKmh: null, heartRate: null,
      distanceMeters: null, resistance: null, targetWatts: null, ergBiasWatts: 0,
      avgPowerWatts: null, avgHeartRate: null, avgCadenceRpm: null,
      maxPowerWatts: null, maxHeartRate: null, maxCadenceRpm: null,
      lastMetricsMs: 0,
    };
    this.samples = [];
    this.#powerSum = 0;
    this.#powerN = 0;
    this.#hrSum = 0;
    this.#hrN = 0;
    this.#cadSum = 0;
    this.#cadN = 0;
    this.#distMeters = 0;
    this.dispatchEvent(new CustomEvent('telemetry', { detail: this.state }));
  }
}
