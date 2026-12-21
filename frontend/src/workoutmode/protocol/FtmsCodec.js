/**
 * Codec for the Bluetooth Fitness Machine Service — Indoor Bike Data
 * (0x2AD2) parsing, Control Point (0x2AD9) encoding/decoding, plus the
 * Cycling Power measurement (0x2A63).
 *
 * Direct port of GearLink core/protocol/Ftms.kt — same flag order,
 * same truncation rules.
 */

// 0x2AD2 flags — each bit announces one optional field, in a fixed order.
const FLAG_MORE_DATA = 0x01;
const FLAG_AVG_SPEED = 0x02;
const FLAG_INSTANT_CADENCE = 0x04;
const FLAG_AVG_CADENCE = 0x08;
const FLAG_TOTAL_DISTANCE = 0x10;
const FLAG_RESISTANCE_LEVEL = 0x20;
const FLAG_INSTANT_POWER = 0x40;
const FLAG_AVG_POWER = 0x80;
const FLAG_EXPANDED_ENERGY = 0x100;
const FLAG_HEART_RATE = 0x200;
const FLAG_METABOLIC = 0x400;
const FLAG_ELAPSED_TIME = 0x800;
const FLAG_REMAINING_TIME = 0x1000;

// Control Point opcodes — both directions share the numbering.
export const OP_REQUEST_CONTROL = 0x00;
export const OP_RESET = 0x01;
export const OP_SET_TARGET_SPEED = 0x02;
export const OP_SET_TARGET_INCLINATION = 0x03;
export const OP_SET_TARGET_RESISTANCE = 0x04;
export const OP_SET_TARGET_POWER = 0x05;
export const OP_START_RESUME = 0x07;
export const OP_STOP_PAUSE = 0x08;
export const OP_SET_INDOOR_BIKE_SIM = 0x11;
export const OP_RESPONSE = 0x80;

// Result codes returned in 0x80 responses.
export const RESULT_SUCCESS = 0x01;
export const RESULT_NOT_SUPPORTED = 0x02;
export const RESULT_INVALID_PARAM = 0x03;
export const RESULT_OPERATION_FAILED = 0x04;
export const RESULT_CONTROL_NOT_PERMITTED = 0x05;

/** How a resistance level is packed into the 0x04 command. */
export const ResistanceEncoding = Object.freeze({
  /** Spec form: single byte carrying level×10 (0.1 units). */
  SPEC_U8: 'SPEC_U8',
  /** Single byte carrying the raw level — common on budget bikes. */
  RAW_U8: 'RAW_U8',
  /** Single byte carrying level×10 (same bits as SPEC_U8). */
  TIMES10_U8: 'TIMES10_U8',
  /** Two little-endian bytes carrying level×10. */
  TIMES10_U16: 'TIMES10_U16',
});

/** Parsed Indoor Bike Data frame. */
export class BikeData {
  constructor({ flags = 0, speedKmh = null, cadenceRpm = null, distanceMeters = null,
                resistanceLevel = null, powerWatts = null, heartRate = null } = {}) {
    this.flags = flags;
    this.speedKmh = speedKmh;
    this.cadenceRpm = cadenceRpm;
    this.distanceMeters = distanceMeters;
    this.resistanceLevel = resistanceLevel;
    this.powerWatts = powerWatts;
    this.heartRate = heartRate;
  }
}

/**
 * Parse a 0x2AD2 notification. Field order is fixed by spec; a
 * truncated field means everything after it is garbage too, so we
 * bail rather than misread leftover bytes.
 * @param {DataView|Uint8Array} data
 */
export function parseBikeData(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (bytes.length < 3) return new BikeData();
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  const flags = dv.getUint16(p, true); p += 2;

  const out = { flags };
  const finish = () => new BikeData(out);

  // Bit 0 inverted: speed is present unless "more data" is set.
  if ((flags & FLAG_MORE_DATA) === 0) {
    if (bytes.length - p < 2) return finish();
    out.speedKmh = dv.getUint16(p, true) / 100; p += 2;
  }
  if (flags & FLAG_AVG_SPEED) {
    if (bytes.length - p < 2) return finish();
    p += 2;
  }
  if (flags & FLAG_INSTANT_CADENCE) {
    if (bytes.length - p < 2) return finish();
    out.cadenceRpm = dv.getUint16(p, true) / 2; p += 2;
  }
  if (flags & FLAG_AVG_CADENCE) {
    if (bytes.length - p < 2) return finish();
    p += 2;
  }
  if (flags & FLAG_TOTAL_DISTANCE) {
    if (bytes.length - p < 3) return finish();
    out.distanceMeters = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16); p += 3;
  }
  if (flags & FLAG_RESISTANCE_LEVEL) {
    if (bytes.length - p < 2) return finish();
    out.resistanceLevel = dv.getInt16(p, true); p += 2;
  }
  if (flags & FLAG_INSTANT_POWER) {
    if (bytes.length - p < 2) return finish();
    out.powerWatts = dv.getInt16(p, true); p += 2;
  }
  if (flags & FLAG_AVG_POWER) {
    if (bytes.length - p < 2) return finish();
    p += 2;
  }
  // Expended energy: total u16 + per-hour u16 + per-minute u8 = 5 bytes.
  if (flags & FLAG_EXPANDED_ENERGY) {
    if (bytes.length - p < 5) return finish();
    p += 5;
  }
  if (flags & FLAG_HEART_RATE) {
    if (bytes.length - p < 1) return finish();
    out.heartRate = bytes[p]; p += 1;
  }
  if (flags & FLAG_METABOLIC) {
    if (bytes.length - p < 1) return finish();
    p += 1;
  }
  if (flags & FLAG_ELAPSED_TIME) {
    if (bytes.length - p < 2) return finish();
    p += 2;
  }
  if (flags & FLAG_REMAINING_TIME) {
    if (bytes.length - p < 2) return finish();
    p += 2;
  }
  return finish();
}

/**
 * 0x2ACC Fitness Machine Feature — u32 little-endian where bits 0-15
 * announce reported-data fields and bits 16-31 announce which target
 * settings (control opcodes) the machine actually implements. A
 * device that skips the characteristic returns null and callers fall
 * back to name-based quirks.
 */
const TSF_SPEED_TARGET = 0x10000;
const TSF_INCLINATION_TARGET = 0x20000;
const TSF_RESISTANCE_TARGET = 0x40000;
const TSF_POWER_TARGET = 0x80000;
const TSF_INDOOR_BIKE_SIM = 0x20000000;

export function parseFitnessMachineFeatures(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (bytes.length < 4) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const raw = dv.getUint32(0, true);
  return {
    raw,
    speedTarget: (raw & TSF_SPEED_TARGET) !== 0,
    inclinationTarget: (raw & TSF_INCLINATION_TARGET) !== 0,
    resistanceTarget: (raw & TSF_RESISTANCE_TARGET) !== 0,
    powerTarget: (raw & TSF_POWER_TARGET) !== 0,
    simParams: (raw & TSF_INDOOR_BIKE_SIM) !== 0,
  };
}

/** Parsed Cycling Power Measurement (0x2A63). */
export function parsePowerMeasurement(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (bytes.length < 4) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  const flags = dv.getUint16(p, true); p += 2;
  const powerWatts = dv.getInt16(p, true); p += 2;

  if ((flags & 0x01) && bytes.length - p >= 1) p += 1;
  if ((flags & 0x04) && bytes.length - p >= 2) p += 2;
  if ((flags & 0x10) && bytes.length - p >= 6) p += 6;
  let crankRevs = null;
  let crankTime1024 = null;
  if ((flags & 0x20) && bytes.length - p >= 4) {
    crankRevs = dv.getUint16(p, true);
    crankTime1024 = dv.getUint16(p + 2, true);
  }
  return { powerWatts, crankRevs, crankTime1024 };
}

/**
 * RPM between two crank samples; time ticks are 1/1024 s and both
 * counters wrap at 16 bits, so deltas are masked.
 */
export function cadenceFromCrank(prevRevs, prevTime, revs, time) {
  const dRevs = (revs - prevRevs) & 0xffff;
  const dTime = (time - prevTime) & 0xffff;
  if (dTime <= 0 || dRevs <= 0) return null;
  return (dRevs * 60 * 1024) / dTime;
}

// ── Control Point writes ─────────────────────────────────────────

export function writeRequestControl() { return new Uint8Array([OP_REQUEST_CONTROL]); }
export function writeReset() { return new Uint8Array([OP_RESET]); }
export function writeStart() { return new Uint8Array([OP_START_RESUME]); }
export function writeStopPause() { return new Uint8Array([OP_STOP_PAUSE]); }

/** OP_SET_TARGET_POWER (0x05): sint16 watts, little-endian. */
export function writeTargetPower(watts) {
  const b = new Uint8Array(3);
  const dv = new DataView(b.buffer);
  b[0] = OP_SET_TARGET_POWER;
  dv.setInt16(1, watts, true);
  return b;
}

/** OP_SET_TARGET_RESISTANCE (0x04): internal 0–100 → wire level×10. */
export function writeTargetResistance(percent) {
  return new Uint8Array([OP_SET_TARGET_RESISTANCE, Math.max(0, Math.min(100, percent)) * 2]);
}

/** Device-native resistance level with the per-model wire encoding. */
export function writeResistanceLevel(level, encoding) {
  switch (encoding) {
    case ResistanceEncoding.RAW_U8:
      return new Uint8Array([OP_SET_TARGET_RESISTANCE, level & 0xff]);
    case ResistanceEncoding.TIMES10_U8:
    case ResistanceEncoding.SPEC_U8:
      return new Uint8Array([OP_SET_TARGET_RESISTANCE, (level * 10) & 0xff]);
    case ResistanceEncoding.TIMES10_U16: {
      const v = level * 10;
      return new Uint8Array([OP_SET_TARGET_RESISTANCE, v & 0xff, (v >> 8) & 0xff]);
    }
    default:
      return new Uint8Array([OP_SET_TARGET_RESISTANCE, (level * 10) & 0xff]);
  }
}

/** OP_SET_INDOOR_BIKE_SIM (0x11): wind s16×1000, grade s16×100, crr u8×1e-4, cw u8×100. */
export function writeSimulation(windMps, gradePercent, crr, cw) {
  const b = new Uint8Array(7);
  const dv = new DataView(b.buffer);
  b[0] = OP_SET_INDOOR_BIKE_SIM;
  dv.setInt16(1, Math.round(windMps * 1000), true);
  dv.setInt16(3, Math.round(gradePercent * 100), true);
  b[5] = Math.round(crr * 10000) & 0xff;
  b[6] = Math.round(cw * 100) & 0xff;
  return b;
}

/** Parse a control-point write/response into {opcode, params}. */
export function parseControlWrite(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (bytes.length === 0) return null;
  return { opcode: bytes[0], params: bytes.slice(1) };
}

/** 0x80 response decoder → {requestOpcode, result}. */
export function parseControlResponse(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (bytes.length < 3 || bytes[0] !== OP_RESPONSE) return null;
  return { requestOpcode: bytes[1], result: bytes[2] };
}

/**
 * Canonical grade↔level mapping shared by drivers that can only
 * express resistance as slope. Level 30 is flat.
 */
export const gradeToResistance = (grade) =>
  Math.max(0, Math.min(100, Math.round(grade * 1.5 + 30)));

export const resistanceToGrade = (level) => (level - 30) / 1.5;
