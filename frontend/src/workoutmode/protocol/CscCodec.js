/**
 * CSC Measurement (0x2A5B) decoder — cadence is computed from the
 * crank revolution counter and speed from the wheel revolution
 * counter, each paired with its 1/1024 s timestamp across consecutive
 * notifications. Smart trainers (Tacx Neo et al.) report speed here
 * rather than in FTMS Indoor Bike Data.
 *
 * Stateful — one instance per link (port of GearLink Csc.kt).
 */

const STALE_TICKS = 3 * 1024; // ~3 s in the sensor's 1/1024 s units

export class CscDecoder {
  /** @param wheelCircumferenceM wheel size for revs→distance (trainer
   *  "virtual wheel" — 2096 mm is the standard road circumference). */
  constructor(wheelCircumferenceM = 2.096) {
    this.wheelCircumferenceM = wheelCircumferenceM;
    this.reset();
  }

  reset() {
    this.lastRevs = -1;
    this.lastTime = -1;
    this.lastWheelRevs = -1;
    this.lastWheelTime = -1;
  }

  /**
   * Parse one notification. Returns {cadenceRpm, speedKmh} with null
   * for any field not yet computable (first frame, or stale data).
   * @param {Uint8Array} data
   */
  parse(data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const out = { cadenceRpm: null, speedKmh: null };
    if (bytes.length === 0) return out;
    const flags = bytes[0];
    let o = 1;
    if (flags & 0x01) {
      if (bytes.length < o + 6) return out;
      const revs = (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0;
      const time = bytes[o + 4] | (bytes[o + 5] << 8);
      o += 6;
      out.speedKmh = this.#speed(revs, time);
    }
    if (flags & 0x02) {
      if (bytes.length < o + 4) return out;
      const revs = bytes[o] | (bytes[o + 1] << 8);
      const time = bytes[o + 2] | (bytes[o + 3] << 8);
      out.cadenceRpm = this.#cadence(revs, time);
    }
    return out;
  }

  /** Backwards-compatible cadence-only entry point. */
  parseCadence(data) {
    return this.parse(data).cadenceRpm;
  }

  #cadence(revs, time) {
    if (this.lastRevs < 0) {
      this.lastRevs = revs;
      this.lastTime = time;
      return null;
    }
    const revDelta = (revs - this.lastRevs) & 0xffff;
    const timeDelta = (time - this.lastTime) & 0xffff;
    this.lastRevs = revs;
    this.lastTime = time;
    if (revDelta <= 0) {
      // No new turns — a real zero only after ~3 s of sensor time.
      return timeDelta > STALE_TICKS ? 0 : null;
    }
    if (timeDelta <= 0) return null;
    return Math.min(250, Math.max(0, Math.round((revDelta * 1024 * 60) / timeDelta)));
  }

  /** Wheel revs (u32) + 1/1024 s timestamp → km/h. */
  #speed(revs, time) {
    if (this.lastWheelRevs < 0) {
      this.lastWheelRevs = revs;
      this.lastWheelTime = time;
      return null;
    }
    const revDelta = (revs - this.lastWheelRevs) >>> 0;
    const timeDelta = (time - this.lastWheelTime) & 0xffff;
    this.lastWheelRevs = revs;
    this.lastWheelTime = time;
    if (revDelta <= 0) {
      return timeDelta > STALE_TICKS ? 0 : null;
    }
    if (timeDelta <= 0) return null;
    const kmh = (revDelta * this.wheelCircumferenceM * 1024 * 3.6) / timeDelta;
    return Math.min(150, Math.round(kmh * 100) / 100);
  }
}

/**
 * Heart Rate Measurement (0x2A37) — flags byte then u8 or u16 bpm.
 */
export function parseHeartRate(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (bytes.length < 2) return null;
  const flags = bytes[0];
  const u16 = (flags & 0x01) !== 0;
  if (u16) {
    if (bytes.length < 3) return null;
    return bytes[1] | (bytes[2] << 8);
  }
  return bytes[1];
}
