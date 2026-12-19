/**
 * BLE UUIDs used by Workout Mode — standard profiles plus the Zwift
 * controller service. Mirrors GearLink's Ids.kt.
 */

const base16 = (short) =>
  `0000${short.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;

// Zwift controller service: 16-bit aliases on the 19ca…09d1 base.
const zwiftUuid = (short) => {
  const s = short.toString(16).padStart(8, '0');
  return `${s.slice(0, 4)}${s.slice(4)}-4651-86e5-fa29dcdd09d1`.replace(/^(\w{4})(\w{4})/, '0000$1$2');
};

export const Ids = {
  // Zwift controllers (Click v1/v2, Play, Ride)
  ZWIFT_SERVICE: zwiftUuid(0x0001),
  ZWIFT_ASYNC: zwiftUuid(0x0002),
  ZWIFT_SYNC_RX: zwiftUuid(0x0003),
  ZWIFT_SYNC_TX: zwiftUuid(0x0004),

  // Fitness Machine Service
  FTMS_SERVICE: base16(0x1826),
  FTMS_FEATURE: base16(0x2acc),
  FTMS_INDOOR_BIKE_DATA: base16(0x2ad2),
  FTMS_CONTROL_POINT: base16(0x2ad9),
  FTMS_STATUS: base16(0x2ada),
  FTMS_TRAINING_STATUS: base16(0x2ad3),
  FTMS_RESISTANCE_RANGE: base16(0x2ad6),
  FTMS_POWER_RANGE: base16(0x2ad8),

  // Cycling Power
  CPS_SERVICE: base16(0x1818),
  CPS_MEASUREMENT: base16(0x2a63),
  CPS_FEATURE: base16(0x2a65),

  // Heart Rate
  HR_SERVICE: base16(0x180d),
  HR_MEASUREMENT: base16(0x2a37),

  // Device Information
  DIS_SERVICE: base16(0x180a),
  DIS_MANUFACTURER: base16(0x2a29),
  DIS_MODEL: base16(0x2a24),
  DIS_SERIAL: base16(0x2a25),
  DIS_FIRMWARE: base16(0x2a26),

  // Cycling Speed and Cadence
  CSC_SERVICE: base16(0x1816),
  CSC_MEASUREMENT: base16(0x2a5b),

  // Tacx UART (classic Neo control)
  TACX_UART_SERVICE: '6e40fec1-b5a3-f393-e0a9-e50e24dcca9e',
  TACX_UART_RX: '6e40fec2-b5a3-f393-e0a9-e50e24dcca9e',
  TACX_UART_TX: '6e40fec3-b5a3-f393-e0a9-e50e24dcca9e',

  // Wahoo trainer command channel
  WAHOO_SERVICE: 'a026ee01-0a7d-4ab3-97fa-f1500f9feb8b',
  WAHOO_CONTROL: 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b',

  // Elite / Stages
  ELITE_SERVICE: '347b0001-7635-408b-8918-8ff3949ce592',
  ELITE_WRITE: '347b0010-7635-408b-8918-8ff3949ce592',
  ELITE_WRITE2: '347b0018-7635-408b-8918-8ff3949ce592',

  // Some trainers expose the Zwift controller protocol on this service
  ZWIFT_RIDE_SERVICE: base16(0xfc82),
};

/** Every service we may want to access — must all be listed in
 *  optionalServices for requestDevice to expose them. */
export const OPTIONAL_SERVICES = [
  Ids.FTMS_SERVICE,
  Ids.CPS_SERVICE,
  Ids.HR_SERVICE,
  Ids.DIS_SERVICE,
  Ids.CSC_SERVICE,
  Ids.ZWIFT_SERVICE,
  Ids.ZWIFT_RIDE_SERVICE,
  Ids.TACX_UART_SERVICE,
  Ids.WAHOO_SERVICE,
  Ids.ELITE_SERVICE,
  Ids.FTMS_SERVICE,
];

// Zwift async frame message types (first byte)
export const MSG_CLICK = 0x37;
export const MSG_PLAY = 0x07;
export const MSG_RIDE = 0x23;
export const MSG_BATTERY = 0x15;
