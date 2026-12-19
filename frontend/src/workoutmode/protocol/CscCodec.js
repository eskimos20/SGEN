/**
 * CSC Measurement (0x2A5B) decoder — cadence is computed from the
 * crank revolution counter and its 1/1024 s timestamp across
 * consecutive notifications.
 *
 * Stateful — one instance per link (port of GearLink Csc.kt).
 */

const STALE_TICKS = 3 * 1024; // ~3 s in the sensor's 1/1024 s units

export class CscDecoder {
  constructor() {
    this.reset();
  }

  reset() {
    this.lastRevs = -1;
    this.lastTime = -1;
  }

  /**
   * Returns rpm once two samples exist, 0 when the cranks have clearly
   * stopped, or null while waiting for usable data.
   * @param {Uint8Array} data
   */
  parseCadence(data) {
    const crank = this.#crank(data);
    if (!crank) return null;
    if (this.lastRevs < 0) {
      this.lastRevs = crank.revs;
      this.lastTime = crank.time;
      return null;
    }
    const revDelta = (crank.revs - this.lastRevs) & 0xffff;
    const timeDelta = (crank.time - this.lastTime) & 0xffff;
    this.lastRevs = crank.revs;
    this.lastTime = crank.time;
    if (revDelta <= 0) {
      // No new turns — a real zero only after ~3 s of sensor time.
      return timeDelta > STALE_TICKS ? 0 : null;
    }
    if (timeDelta <= 0) return null;
    return Math.min(250, Math.max(0, Math.round((revDelta * 1024 * 60) / timeDelta)));
  }

  /**
   * Layout: flags byte, optional 6-byte wheel block (flag 0x01),
   * optional 4-byte crank block (flag 0x02).
   */
  #crank(data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (bytes.length === 0) return null;
    const flags = bytes[0];
    let o = 1;
    if (flags & 0x01) {
      if (bytes.length < o + 6) return null;
      o += 6;
    }
    if (flags & 0x02) {
      if (bytes.length < o + 4) return null;
      const revs = bytes[o] | (bytes[o + 1] << 8);
      const time = bytes[o + 2] | (bytes[o + 3] << 8);
      return { revs, time };
    }
    return null;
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
