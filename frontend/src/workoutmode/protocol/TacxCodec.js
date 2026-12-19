/**
 * Frame builders for the Tacx UART protocol.
 * Layout: 0xA4 sync, length, message id, channel, payload, checksum.
 * Power commands use an XOR checksum while the slope command uses
 * sum+1 — the units are picky about which.
 * Port of GearLink protocol/Tacx.kt (builders only).
 */

const xorChecksum = (frame, end = frame.length - 1) => {
  let cs = 0;
  for (let i = 0; i < end; i++) cs ^= frame[i];
  return cs & 0xff;
};

/** Page 0x31 — ERG target stored as watts×4. */
export function encodeTargetPower(watts) {
  const w = Math.max(0, watts);
  const frame = new Uint8Array([
    0xa4, 0x09, 0x4e, 0x05,
    0x31, 0xff, 0xff, 0xff, 0xff, 0xff,
    (w * 4) & 0xff, ((w * 4) >> 8) & 0xff, 0x00,
  ]);
  frame[12] = xorChecksum(frame);
  return frame;
}

/**
 * Page 0x37 — user configuration: rider weight (0.01 kg), wheel
 * diameter and gear ratio (0.03 units). XOR over bytes 1..11.
 */
export function encodeUserConfiguration(userWeightKg, wheelDiameterM = 0.70, gearRatio = 1.0) {
  const frame = new Uint8Array([
    0xa4, 0x09, 0x4e, 0x05,
    0x37, 0x00, 0x00, 0xff, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
  const weight = Math.round(userWeightKg / 0.01);
  frame[5] = weight & 0xff;
  frame[6] = (weight >> 8) & 0xff;
  const wheelMain = Math.round(wheelDiameterM / 0.01);
  const wheelOffset = Math.round((wheelDiameterM - Math.round(wheelDiameterM * 100) / 100) / 0.001);
  frame[8] = wheelOffset & 0xff;
  frame[10] = wheelMain & 0xff;
  frame[11] = Math.round(gearRatio / 0.03) & 0xff;
  let cs = 0;
  for (let i = 1; i < frame.length - 1; i++) cs ^= frame[i];
  frame[12] = cs & 0xff;
  return frame;
}

/** Page 0x33 — slope as (grade + 200) × 100, sum+1 checksum. */
export function encodeInclination(gradePercent) {
  const v = Math.round((gradePercent + 200) * 100);
  const frame = new Uint8Array([
    0xa4, 0x09, 0x4e, 0x05,
    0x33, 0xff, 0xff, 0xff, 0xff,
    v & 0xff, (v >> 8) & 0xff, 0xff, 0x00,
  ]);
  let cs = 0;
  for (let i = 1; i <= 11; i++) cs = (cs + frame[i]) & 0xff;
  frame[12] = (cs + 1) & 0xff;
  return frame;
}

/** Basic resistance page 0x30 — level in 0.5 % steps (0–200). */
export function encodeBasicResistance(percent) {
  const v = Math.max(0, Math.min(200, Math.round(percent * 2)));
  const frame = new Uint8Array([
    0xa4, 0x09, 0x4e, 0x05,
    0x30, v & 0xff, (v >> 8) & 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00,
  ]);
  frame[12] = xorChecksum(frame);
  return frame;
}
