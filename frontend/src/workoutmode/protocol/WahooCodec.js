/**
 * Wahoo command-frame builders — opcode byte plus little-endian
 * values; most take a single u16 argument.
 * Port of GearLink protocol/Wahoo.kt.
 */

export const OP_UNLOCK = 0x20;
export const OP_RESISTANCE_MODE = 0x40;
export const OP_STANDARD_MODE = 0x41;
export const OP_ERG_MODE = 0x42;
export const OP_SIM_MODE = 0x43;
export const OP_SIM_CRR = 0x44;
export const OP_SIM_WIND_RESISTANCE = 0x45;
export const OP_SIM_GRADE = 0x46;
export const OP_SIM_WIND_SPEED = 0x47;
export const OP_WHEEL_CIRCUMFERENCE = 0x48;

const lo = (v) => v & 0xff;
const hi = (v) => (v >> 8) & 0xff;
const frame16 = (op, v) => new Uint8Array([op, lo(v), hi(v)]);
const clamp = (v, lo2, hi2) => Math.max(lo2, Math.min(hi2, v));

/** Opens the command channel — the magic bytes never change. */
export const unlock = () => new Uint8Array([OP_UNLOCK, 0xee, 0xfc]);

/** Brake fraction, inverted onto a 0–16383 scale. */
export function resistanceMode(fraction) {
  const norm = clamp(Math.round((1 - clamp(fraction, 0, 1)) * 16383), 0, 16383);
  return frame16(OP_RESISTANCE_MODE, norm);
}

export const standardMode = (level) =>
  new Uint8Array([OP_STANDARD_MODE, clamp(level, 0, 255)]);

export const ergMode = (watts) => frame16(OP_ERG_MODE, clamp(watts, 0, 65535));

/** Simulation physics: rider mass and both drag coefficients in one frame. */
export function simMode(weightKg, crr, cw) {
  const w = Math.round(clamp(weightKg, 0, 655.35) * 100);
  const r = Math.round(clamp(crr, 0, 65.535) * 1000);
  const c = Math.round(clamp(cw, 0, 65.535) * 1000);
  return new Uint8Array([OP_SIM_MODE, lo(w), hi(w), lo(r), hi(r), lo(c), hi(c)]);
}

/** Grade percent mapped onto the unsigned u16 range, −100 %..+100 %. */
export function simGrade(gradePercent) {
  const frac = clamp(gradePercent / 100, -1, 1);
  const norm = clamp(Math.round(((frac + 1) * 65535) / 2), 0, 65535);
  return frame16(OP_SIM_GRADE, norm);
}

export const setWheelCircumference = (mm) =>
  frame16(OP_WHEEL_CIRCUMFERENCE, clamp(Math.round(mm * 10), 0, 65535));

/** Wind speed biased into unsigned space before encoding. */
export function simWindSpeed(mps) {
  const norm = Math.round((clamp(mps, -32.767, 32.767) + 32.767) * 1000);
  return frame16(OP_SIM_WIND_SPEED, clamp(norm, 0, 65535));
}

export const simCrr = (crr) =>
  frame16(OP_SIM_CRR, Math.round(clamp(crr, 0, 65.535) * 1000));
