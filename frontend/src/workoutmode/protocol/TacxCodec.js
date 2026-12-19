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

/**
 * Incoming Tacx UART frame → decoded FE-C data page, or null.
 * Layout mirrors the TX builders: 0xA4 sync, length, message id,
 * channel, payload, checksum. Broadcast data pages arrive as msg 0x4E
 * with an 8-byte ANT payload.
 */
export function parseDataPage(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (bytes.length < 5 || bytes[0] !== 0xa4) return null;
  const len = bytes[1];
  if (bytes.length < len + 3 || bytes[2] !== 0x4e) return null;
  return { channel: bytes[3], payload: bytes.slice(4, 4 + len - 1) };
}

/**
 * FE-C General FE Data page (0x10) → {speedKmh, distanceMeters,
 * heartRate}. Payload: page, equipment type, elapsed (0.25 s),
 * distance (m), speed u16 LE (0.001 m/s), HR, caps/FE-state.
 * Speed 0xffff marks "invalid" on some firmwares — treated as absent.
 */
export function parseGeneralFePage(payload) {
  if (!payload || payload.length < 8 || payload[0] !== 0x10) return null;
  const speedRaw = payload[4] | (payload[5] << 8);
  return {
    distanceMeters: payload[3],
    speedKmh: speedRaw === 0xffff ? null : speedRaw * 0.001 * 3.6,
    heartRate: payload[6] === 0xff ? null : payload[6],
  };
}
