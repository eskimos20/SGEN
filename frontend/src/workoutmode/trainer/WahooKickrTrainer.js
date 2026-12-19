/**
 * Wahoo Kickr family. Telemetry rides the standard FTMS or CPS path;
 * commands go through the vendor characteristic a026e005 when present.
 * If the vendor handshake is rejected the driver downgrades to plain
 * FTMS control rather than failing outright.
 * Port of GearLink WahooKickrTrainer.kt.
 */
import { Trainer, ControlKind } from './Trainer.js';
import { BleIds } from '../protocol/BleIds.js';
import * as Ftms from '../protocol/FtmsCodec.js';
import * as Wahoo from '../protocol/WahooCodec.js';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

export class WahooKickrTrainer extends Trainer {
  /** @param {import('../transport/BleLink.js').BleLink} link */
  constructor(link, riderWeightKg = () => 75) {
    super();
    this.link = link;
    this.riderWeightKg = riderWeightKg;
    this.#controlKind = ControlKind.NONE;
    this.wahooWriteChar = null;
  }

  #controlKind;
  get name() { return this.link.name; }
  get controlKind() { return this.#controlKind; }
  get modelsAirDrag() { return true; }

  async init() {
    const uuids = this.link.serviceUuids();
    await this.#initDataPath();
    await this.#subscribeCsc();
    try {
      await this.#initWahooControl();
    } catch (e) {
      if (uuids.includes(BleIds.FTMS_SERVICE)) {
        await this.#requestFtmsControl();
      } else {
        throw e;
      }
    }
  }

  /** Prefer FTMS telemetry; CPS is the fallback when FTMS is absent. */
  async #initDataPath() {
    const uuids = this.link.serviceUuids();
    if (uuids.includes(BleIds.FTMS_SERVICE)) {
      await this.link.enableNotifications(BleIds.FTMS_SERVICE, BleIds.FTMS_INDOOR_BIKE_DATA);
      try { await this.link.enableNotifications(BleIds.FTMS_SERVICE, BleIds.FTMS_STATUS); } catch (_) { /* optional */ }
    } else if (uuids.includes(BleIds.CPS_SERVICE)) {
      await this.link.enableNotifications(BleIds.CPS_SERVICE, BleIds.CPS_MEASUREMENT);
    } else {
      throw new Error(`WahooKickrTrainer: neither FTMS nor CPS found — services: ${uuids.join(', ')}`);
    }
  }

  async #subscribeCsc() {
    if (!this.link.serviceUuids().includes(BleIds.CSC_SERVICE)) return;
    try { await this.link.enableNotifications(BleIds.CSC_SERVICE, BleIds.CSC_MEASUREMENT); } catch (_) { /* optional */ }
  }

  /**
   * Vendor handshake: unlock, configure simulation physics with the
   * rider's mass, and set a wheel circumference.
   */
  async #initWahooControl() {
    if (!this.link.hasCharacteristic(BleIds.WAHOO_SERVICE, BleIds.WAHOO_CONTROL)) {
      throw new Error('Wahoo control characteristic missing');
    }
    const rx = BleIds.WAHOO_CONTROL;
    this.wahooWriteChar = rx;

    // Subscribe the service's response chars — replies arrive on the
    // sibling characteristics of the Wahoo service.
    for (const c of await this.#wahooChars()) {
      try { await this.link.enableNotifications(BleIds.WAHOO_SERVICE, c); } catch (_) { /* optional */ }
    }

    await this.link.write(BleIds.WAHOO_SERVICE, rx, Wahoo.unlock(), true);
    await delay(700);
    await this.link.write(BleIds.WAHOO_SERVICE, rx,
      Wahoo.simMode(this.riderWeightKg(), 0.004, 0.4), true);
    await delay(700);
    try {
      await this.link.write(BleIds.WAHOO_SERVICE, rx, Wahoo.setWheelCircumference(2070), true);
    } catch (_) { /* cosmetic */ }
    await delay(200);
    this.#controlKind = ControlKind.VENDOR;
  }

  /** Standard Wahoo response characteristics — replies arrive on the
   *  siblings of the control char (enumeration is not exposed by Web
   *  BLE, so the known set is subscribed explicitly). */
  #wahooChars() {
    return [
      'a026e002-0a7d-4ab3-97fa-f1500f9feb8b',
      'a026e003-0a7d-4ab3-97fa-f1500f9feb8b',
      'a026e004-0a7d-4ab3-97fa-f1500f9feb8b',
    ];
  }

  async #requestFtmsControl() {
    try {
      await this.link.enableNotifications(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, true);
    } catch (_) { /* optional */ }
    await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, Ftms.writeRequestControl());
    await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, Ftms.writeStart());
    this.#controlKind = ControlKind.FTMS;
  }

  async sendControl(cmd) {
    if (this.#controlKind === ControlKind.VENDOR) return this.#sendWahoo(cmd);
    if (this.#controlKind === ControlKind.FTMS) return this.#sendFtms(cmd);
    throw new Error('WahooKickrTrainer: no control channel');
  }

  /** Map FTMS opcodes onto Wahoo frames. Lifecycle opcodes are acked
   *  without a write — they have no Wahoo equivalent. */
  async #sendWahoo(cmd) {
    const rx = this.wahooWriteChar;
    if (!rx) throw new Error('Wahoo write char missing');
    let frame;
    switch (cmd.opcode) {
      case Ftms.OP_SET_TARGET_POWER:
        if (cmd.params.length >= 2) frame = Wahoo.ergMode(cmd.params[0] | (cmd.params[1] << 8));
        break;
      case Ftms.OP_SET_TARGET_INCLINATION: {
        const raw = cmd.params[0] | (cmd.params[1] << 8);
        const grade = ((raw & 0x8000) ? raw - 0x10000 : raw) / 10;
        frame = Wahoo.simGrade(grade);
        break;
      }
      case Ftms.OP_SET_INDOOR_BIKE_SIM: {
        const raw = cmd.params[2] | (cmd.params[3] << 8);
        const grade = ((raw & 0x8000) ? raw - 0x10000 : raw) / 100;
        frame = Wahoo.simGrade(grade);
        break;
      }
      case Ftms.OP_SET_TARGET_RESISTANCE:
        frame = Wahoo.resistanceMode(Math.min(100, Math.max(1, cmd.params[0] / 2)) / 100);
        break;
      case Ftms.OP_REQUEST_CONTROL:
      case Ftms.OP_RESET:
      case Ftms.OP_START_RESUME:
      case Ftms.OP_STOP_PAUSE:
        return;
      default:
        break;
    }
    if (!frame) throw new Error(`Wahoo: opcode 0x${cmd.opcode.toString(16)} not supported`);
    await this.link.write(BleIds.WAHOO_SERVICE, rx, frame, true);
  }

  async #sendFtms(cmd) {
    const bytes = this.#encodeFtms(cmd);
    if (!bytes) throw new Error(`FTMS: opcode 0x${cmd.opcode.toString(16)} not supported`);
    await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, bytes, true);
  }

  #encodeFtms(cmd) {
    switch (cmd.opcode) {
      case Ftms.OP_SET_TARGET_RESISTANCE:
        return Ftms.writeTargetResistance(cmd.params[0] / 2);
      case Ftms.OP_SET_TARGET_POWER:
        return Ftms.writeTargetPower(cmd.params[0] | (cmd.params[1] << 8));
      case Ftms.OP_SET_TARGET_INCLINATION: {
        const raw = cmd.params[0] | (cmd.params[1] << 8);
        return Ftms.writeSimulation(0, ((raw & 0x8000) ? raw - 0x10000 : raw) / 10, 0.004, 0.51);
      }
      case Ftms.OP_SET_INDOOR_BIKE_SIM: {
        const s16 = (o) => {
          const v = cmd.params[o] | (cmd.params[o + 1] << 8);
          return (v & 0x8000) ? v - 0x10000 : v;
        };
        return Ftms.writeSimulation(s16(0) / 1000, s16(2) / 100, cmd.params[4] / 10000, cmd.params[5] / 100);
      }
      case Ftms.OP_REQUEST_CONTROL: return Ftms.writeRequestControl();
      case Ftms.OP_RESET: return Ftms.writeReset();
      case Ftms.OP_START_RESUME: return Ftms.writeStart();
      case Ftms.OP_STOP_PAUSE: return Ftms.writeStopPause();
      default: return null;
    }
  }
}
