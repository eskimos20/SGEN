/**
 * All BLE service/characteristic UUIDs used by Workout Mode.
 * Direct port of GearLink core/protocol/Ids.kt.
 */

/** Standard Bluetooth base: 0000xxxx-0000-1000-8000-00805f9b34fb */
const base16 = (short) =>
  `0000${short.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;

/** Zwift base: 0000xxxx-19ca-4651-86e5-fa29dcdd09d1 */
const zwiftShort = (short) =>
  `0000${short.toString(16).padStart(4, '0')}-19ca-4651-86e5-fa29dcdd09d1`;

export const BleIds = Object.freeze({
  // ── Zwift controller family ─────────────────────────────────────
  ZWIFT_SERVICE: zwiftShort(0x0001),
  ZWIFT_ASYNC: zwiftShort(0x0002),
  ZWIFT_SYNC_RX: zwiftShort(0x0003),
  ZWIFT_SYNC_TX: zwiftShort(0x0004),
  ZWIFT_RIDE_SERVICE: base16(0xfc82),

  // ── Fitness Machine Service ─────────────────────────────────────
  FTMS_SERVICE: base16(0x1826),
  FTMS_FEATURE: base16(0x2acc),
  FTMS_INDOOR_BIKE_DATA: base16(0x2ad2),
  FTMS_TRAINING_STATUS: base16(0x2ad3),
  FTMS_RESISTANCE_RANGE: base16(0x2ad6),
  FTMS_POWER_RANGE: base16(0x2ad8),
  FTMS_CONTROL_POINT: base16(0x2ad9),
  FTMS_STATUS: base16(0x2ada),

  // ── Cycling Power Service ───────────────────────────────────────
  CPS_SERVICE: base16(0x1818),
  CPS_MEASUREMENT: base16(0x2a63),
  CPS_FEATURE: base16(0x2a65),
  CPS_SENSOR_LOCATION: base16(0x2a5d),

  // ── Heart Rate ──────────────────────────────────────────────────
  HR_SERVICE: base16(0x180d),
  HR_MEASUREMENT: base16(0x2a37),

  // ── Device Information ──────────────────────────────────────────
  DIS_SERVICE: base16(0x180a),
  DIS_MANUFACTURER: base16(0x2a29),
  DIS_MODEL: base16(0x2a24),
  DIS_SERIAL: base16(0x2a25),
  DIS_FIRMWARE: base16(0x2a26),

  // ── Cycling Speed and Cadence ───────────────────────────────────
  CSC_SERVICE: base16(0x1816),
  CSC_MEASUREMENT: base16(0x2a5b),

  // ── Vendor control channels ─────────────────────────────────────
  TACX_UART_SERVICE: '6e40fec1-b5a3-f393-e0a9-e50e24dcca9e',
  TACX_UART_RX: '6e40fec2-b5a3-f393-e0a9-e50e24dcca9e',
  TACX_UART_TX: '6e40fec3-b5a3-f393-e0a9-e50e24dcca9e',

  WAHOO_SERVICE: 'a026ee01-0a7d-4ab3-97fa-f1500f9feb8b',
  WAHOO_CONTROL: 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b',

  ELITE_SERVICE: '347b0001-7635-408b-8918-8ff3949ce592',
  ELITE_WRITE: '347b0010-7635-408b-8918-8ff3949ce592',
  ELITE_WRITE2: '347b0018-7635-408b-8918-8ff3949ce592',

  BKOOL_SERVICE: 'f03ee000-4910-473c-be46-960948c2f59c',
  BKOOL_WRITE: 'f03ee002-4910-473c-be46-960948c2f59c',
  BKOOL_NOTIFY: 'f03ee006-4910-473c-be46-960948c2f59c',

  XCX_SERVICE: '0000fff0-0000-1000-8000-00805f9b34fb',
  XCX_NOTIFY: '0000fff6-0000-1000-8000-00805f9b34fb',

  KINETIC_SERVICE: 'e9410200-b434-446b-b5cc-36592fc4c724',
  KINETIC_POWER: 'e9410201-b434-446b-b5cc-36592fc4c724',

  CYCLEOPS_SERVICE: 'c0f4013a-a837-4165-bab9-654ef70747c6',
  CYCLEOPS_CONTROL_POINT: 'ca31a533-a858-4dc7-a650-fdeb6dad4c14',

  TECHNOGYM_SERVICE: 'a913bfc0-929e-11e5-b928-0002a5d5c51b',
  TECHNOGYM_WRITE: '58094966-498c-470d-8051-37e617a13895',
});

/**
 * Services that must be declared in requestDevice's optionalServices
 * so the granted device exposes them after connect.
 */
export const OPTIONAL_SERVICES = Object.freeze([
  BleIds.FTMS_SERVICE,
  BleIds.CPS_SERVICE,
  BleIds.HR_SERVICE,
  BleIds.DIS_SERVICE,
  BleIds.CSC_SERVICE,
  BleIds.ZWIFT_SERVICE,
  BleIds.ZWIFT_RIDE_SERVICE,
  BleIds.TACX_UART_SERVICE,
  BleIds.WAHOO_SERVICE,
  BleIds.ELITE_SERVICE,
  BleIds.BKOOL_SERVICE,
  BleIds.XCX_SERVICE,
  BleIds.KINETIC_SERVICE,
  BleIds.CYCLEOPS_SERVICE,
  BleIds.TECHNOGYM_SERVICE,
]);

/** Zwift async message type bytes (first byte of 0x0002 frames). */
export const ZwiftMsg = Object.freeze({
  CLICK: 0x37,
  PLAY: 0x07,
  RIDE: 0x23,
  BATTERY: 0x15,
});

/** "RideOn" greeting — wakes the controller's async stream. */
export const RIDE_ON = Uint8Array.from([0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e]);

/** Characteristic tail ids shared by the legacy ZAP and fc82 services. */
export const ZwiftTail = Object.freeze({
  ASYNC: 0x0002,
  WRITE: 0x0003,
  SYNC: 0x0004,
});
