/**
 * Contract every trainer driver fulfils (port of GearLink Trainer.kt).
 * Implementations hide vendor differences behind one shape: subscribe
 * to notifications, run a one-time setup, accept FTMS-shaped commands.
 */

export const ControlKind = Object.freeze({
  NONE: 'NONE',
  FTMS: 'FTMS',
  VENDOR: 'VENDOR',
});

/**
 * @typedef {Object} TrainerMetrics
 * @property {number|null} powerWatts
 * @property {number|null} cadenceRpm
 * @property {number|null} speedKmh
 * @property {number|null} distanceKm
 * @property {number|null} heartRate
 * @property {number|null} resistance
 */

export class Trainer {
  /** Advertised name of the BLE peripheral. */
  get name() { throw new Error('abstract'); }

  /** Which command path ended up active after init(). */
  get controlKind() { return ControlKind.NONE; }

  /**
   * Whether the trainer honours target-power (ERG) writes — drivers
   * that can prove otherwise (FTMS feature bits, protocol knowledge)
   * override this. Used by the session/UI to flag advisory-only mode.
   */
  get ergCapable() { return true; }

  /**
   * One-time setup: enable subscriptions and negotiate the command
   * channel. Must complete before any control write is attempted.
   */
  async init() { throw new Error('abstract'); }

  /**
   * Deliver an FTMS-shaped command {opcode, params:Uint8Array}.
   * Drivers translate into whatever wire format the device needs.
   */
  async sendControl(cmd) { throw new Error('abstract'); }

  /** Shortcut for the common "hold this wattage" request. */
  async sendErgTargetPower(watts) {
    return this.sendControl({
      opcode: 0x05, // OP_SET_TARGET_POWER
      params: new Uint8Array([watts & 0xff, (watts >> 8) & 0xff]),
    });
  }

  /**
   * Called roughly once per second by the session engine — drivers
   * that must poll or retry implement work here.
   */
  async tick() {}
}
