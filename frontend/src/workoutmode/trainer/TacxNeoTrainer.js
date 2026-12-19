/**
 * Tacx Neo family (plus OEM units sharing the UART protocol).
 * Telemetry rides standard FTMS or CPS; control prefers the fc82
 * Zwift service, then the Tacx UART channel, then plain FTMS.
 * Port of GearLink TacxNeoTrainer.kt (ERG/grade path).
 */
import { Trainer, ControlKind } from './Trainer.js';
import { BleIds } from '../protocol/BleIds.js';
import * as Ftms from '../protocol/FtmsCodec.js';
import * as Tacx from '../protocol/TacxCodec.js';

const RIDE_ON = new Uint8Array([0x03, 0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e]); // "RideOn" protobuf-lite

const zwiftTail = (uuid, tail) =>
  uuid.toLowerCase().startsWith(`0000${tail.toString(16).padStart(4, '0')}-`);

export class TacxNeoTrainer extends Trainer {
  /** @param {import('../transport/BleLink.js').BleLink} link */
  constructor(link, riderWeightKg = () => 75) {
    super();
    this.link = link;
    this.riderWeightKg = riderWeightKg;
    this.#controlKind = ControlKind.NONE;
    this.fc82Service = null;
    this.fc82WriteChar = null;
  }

  #controlKind;
  get name() { return this.link.name; }
  get controlKind() { return this.#controlKind; }
  get modelsAirDrag() { return this.#controlKind === 'ZWIFT_FC82' || this.#controlKind === ControlKind.FTMS; }

  async init() {
    await this.#initDataPath();
    await this.#subscribeCsc();
    await this.#detectControlChannel();
  }

  async #initDataPath() {
    const uuids = this.link.serviceUuids();
    if (uuids.includes(BleIds.FTMS_SERVICE)) {
      await this.link.enableNotifications(BleIds.FTMS_SERVICE, BleIds.FTMS_INDOOR_BIKE_DATA);
      try { await this.link.enableNotifications(BleIds.FTMS_SERVICE, BleIds.FTMS_STATUS); } catch (_) { /* optional */ }
    } else if (uuids.includes(BleIds.CPS_SERVICE)) {
      await this.link.enableNotifications(BleIds.CPS_SERVICE, BleIds.CPS_MEASUREMENT);
    } else {
      throw new Error(`TacxNeoTrainer: neither FTMS nor CPS found — services: ${uuids.join(', ')}`);
    }
  }

  async #subscribeCsc() {
    if (!this.link.serviceUuids().includes(BleIds.CSC_SERVICE)) return;
    try { await this.link.enableNotifications(BleIds.CSC_SERVICE, BleIds.CSC_MEASUREMENT); } catch (_) { /* optional */ }
  }

  /** Try fc82 first, then Tacx UART, then plain FTMS — whichever
   *  responds wins. */
  async #detectControlChannel() {
    if (await this.#detectFc82()) {
      this.#controlKind = 'ZWIFT_FC82';
      await this.#sendUserConfiguration();
      return;
    }
    if (this.link.hasCharacteristic(BleIds.TACX_UART_SERVICE, BleIds.TACX_UART_TX)) {
      this.#controlKind = 'TACX_UART';
      try { await this.link.enableNotifications(BleIds.TACX_UART_SERVICE, BleIds.TACX_UART_RX); } catch (_) { /* optional */ }
      await this.#sendUserConfiguration();
      return;
    }
    if (this.link.serviceUuids().includes(BleIds.FTMS_SERVICE)) {
      try { await this.link.enableNotifications(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, true); } catch (_) { /* optional */ }
      try { await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, Ftms.writeRequestControl()); } catch (_) { /* best effort */ }
      try { await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, Ftms.writeStart()); } catch (_) { /* best effort */ }
      this.#controlKind = ControlKind.FTMS;
      return;
    }
    // Read-only sensor mode — telemetry only, no commands.
  }

  /** Page 0x37: rider weight + wheel/gear data. */
  async #sendUserConfiguration() {
    if (!this.link.hasCharacteristic(BleIds.TACX_UART_SERVICE, BleIds.TACX_UART_TX)) return;
    try {
      await this.link.write(BleIds.TACX_UART_SERVICE, BleIds.TACX_UART_TX,
        Tacx.encodeUserConfiguration(this.riderWeightKg()), false);
    } catch (_) { /* cosmetic */ }
  }

  /** fc82 detection — service with chars ending 0003 (write). */
  async #detectFc82() {
    const uuids = this.link.serviceUuids();
    const svcUuid = uuids.includes(BleIds.ZWIFT_RIDE_SERVICE) ? BleIds.ZWIFT_RIDE_SERVICE
      : uuids.includes(BleIds.ZWIFT_SERVICE) ? BleIds.ZWIFT_SERVICE : null;
    if (!svcUuid) return false;
    try {
      const chars = await this.link.characteristicUuids?.(svcUuid);
      const rx = chars?.find((c) => zwiftTail(c, 0x0003));
      if (!rx) return false;
      this.fc82Service = svcUuid;
      this.fc82WriteChar = rx;
      const async0 = chars.find((c) => zwiftTail(c, 0x0002));
      const syncTx = chars.find((c) => zwiftTail(c, 0x0004));
      if (async0) try { await this.link.enableNotifications(svcUuid, async0); } catch (_) { /* optional */ }
      if (syncTx) try { await this.link.enableNotifications(svcUuid, syncTx, true); } catch (_) { /* optional */ }
      await this.link.write(svcUuid, rx, RIDE_ON, false);
      return true;
    } catch (_) {
      this.fc82Service = null;
      this.fc82WriteChar = null;
      return false;
    }
  }

  async sendControl(cmd) {
    switch (this.#controlKind) {
      case 'ZWIFT_FC82': return this.#sendFc82(cmd);
      case 'TACX_UART': return this.#sendUart(cmd);
      case ControlKind.FTMS: return this.#sendFtms(cmd);
      default: throw new Error('TacxNeoTrainer: no control channel');
    }
  }

  /** fc82 uses Zwift hub frames — the FTMS command translates onto
   *  them via the hub command protocol (see GearLink HubCommands.kt);
   *  for ERG the native 0x31 page is expressed as a UART write when
   *  available, else we fall back to FTMS bytes on the fc82 channel. */
  async #sendFc82(cmd) {
    // ERG target goes over the UART page — fc82 units also accept the
    // UART service in parallel, which init already wired up.
    if (this.link.hasCharacteristic(BleIds.TACX_UART_SERVICE, BleIds.TACX_UART_TX)) {
      return this.#sendUart(cmd);
    }
    return this.#sendFtms(cmd);
  }

  async #sendUart(cmd) {
    const frame = (() => {
      switch (cmd.opcode) {
        case Ftms.OP_SET_TARGET_POWER:
          return Tacx.encodeTargetPower(cmd.params[0] | (cmd.params[1] << 8));
        case Ftms.OP_SET_TARGET_INCLINATION: {
          const raw = cmd.params[0] | (cmd.params[1] << 8);
          return Tacx.encodeInclination(((raw & 0x8000) ? raw - 0x10000 : raw) / 10);
        }
        case Ftms.OP_SET_INDOOR_BIKE_SIM: {
          const raw = cmd.params[2] | (cmd.params[3] << 8);
          return Tacx.encodeInclination(((raw & 0x8000) ? raw - 0x10000 : raw) / 100);
        }
        case Ftms.OP_SET_TARGET_RESISTANCE:
          return Tacx.encodeBasicResistance(cmd.params[0] / 2);
        case Ftms.OP_REQUEST_CONTROL:
        case Ftms.OP_RESET:
        case Ftms.OP_START_RESUME:
        case Ftms.OP_STOP_PAUSE:
          return 'ack';
        default:
          return null;
      }
    })();
    if (frame === 'ack') return;
    if (!frame) throw new Error(`Tacx UART: opcode 0x${cmd.opcode.toString(16)} not supported`);
    await this.link.write(BleIds.TACX_UART_SERVICE, BleIds.TACX_UART_TX, frame, false);
  }

  async #sendFtms(cmd) {
    const bytes = (() => {
      switch (cmd.opcode) {
        case Ftms.OP_SET_TARGET_RESISTANCE: return Ftms.writeTargetResistance(cmd.params[0] / 2);
        case Ftms.OP_SET_TARGET_POWER: return Ftms.writeTargetPower(cmd.params[0] | (cmd.params[1] << 8));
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
    })();
    if (!bytes) throw new Error(`FTMS: opcode 0x${cmd.opcode.toString(16)} not supported`);
    await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, bytes, true);
  }
}
