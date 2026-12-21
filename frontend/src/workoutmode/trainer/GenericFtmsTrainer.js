/**
 * Catch-all driver for any trainer that speaks standard Bluetooth
 * profiles. Telemetry comes from Indoor Bike Data (0x2AD2) or Cycling
 * Power (0x2A63), cadence optionally from CSC, commands go to the FTMS
 * Control Point — no translation layer needed.
 *
 * Budget units that ignore sim/ERG opcodes get remapped onto plain
 * resistance writes via FtmsQuirks, and this driver emulates ERG by
 * steering the level against measured power (port of
 * GearLink GenericFtmsTrainer.kt).
 */
import { Trainer, ControlKind } from './Trainer.js';
import { quirkFor, estimatePower } from './FtmsQuirks.js';
import { BleIds } from '../protocol/BleIds.js';
import * as Ftms from '../protocol/FtmsCodec.js';

export class GenericFtmsTrainer extends Trainer {
  /** @param {import('../transport/BleLink.js').BleLink} link */
  constructor(link) {
    super();
    this.link = link;
    this.quirk = quirkFor(link.name);
    this.#controlKind = ControlKind.NONE;
    this.features = null;   // parsed 0x2ACC — null until init reads it

    // Live telemetry for the ERG control loop — filled by the
    // notification tap installed in init().
    this.lastPowerWatts = 0;
    this.lastCadenceRpm = 0;

    // ERG emulation for trainers without a real target-power opcode.
    this.ergTargetWatts = null;
    this.ergLevel = 1;
    this.lastErgAdjustMs = 0;

    // Control Point response bookkeeping: every write expects a 0x80
    // indication; an unanswered write is retried once then dropped.
    this.pendingOpcode = -1;
    this.pendingFrame = null;
    this.pendingSinceMs = 0;
    this.pendingRetried = false;
    this.lastWriteMs = 0;

    /** Models that need quiet time between resistance writes (ms). */
    this.writeGapMs = link.name.toUpperCase().startsWith('DOMYOS') ? 1500 : 0;

    link.addEventListener('ble', (e) => this.#onEvent(e.detail));
  }

  #controlKind;
  get name() { return this.link.name; }
  get controlKind() { return this.#controlKind; }

  /**
   * Whether the unit accepts target-power (ERG) writes. The spec
   * feature bits cap the name quirk — but a quirk flag of false always
   * wins: it encodes a model that advertises the opcode yet ignores it.
   */
  get ergCapable() {
    if (this.#controlKind !== ControlKind.FTMS) return false;
    if (!this.quirk.ergSupported) return false;
    return this.features ? this.features.powerTarget : true;
  }

  /**
   * Whether ANY steering write path exists (power, resistance, sim or
   * inclination remaps). False → telemetry-only device; ERG emulation
   * would just spam writes the unit drops anyway.
   */
  get steerable() {
    if (this.#controlKind !== ControlKind.FTMS) return false;
    const f = this.features;
    if (!f) return true;   // characteristic absent — keep quirk optimism
    return f.powerTarget || f.resistanceTarget || f.simParams || f.inclinationTarget;
  }

  /** Whether the unit models air drag internally (FTMS cw path). */
  get modelsAirDrag() { return true; }

  #onEvent(detail) {
    if (detail.type !== 'notification') return;
    const char = detail.charUuid.toLowerCase();
    if (char === BleIds.FTMS_CONTROL_POINT) {
      const r = Ftms.parseControlResponse(detail.value);
      if (r && r.requestOpcode === this.pendingOpcode) {
        this.pendingOpcode = -1;
        this.pendingFrame = null;
      }
    } else if (char === BleIds.FTMS_INDOOR_BIKE_DATA) {
      const d = Ftms.parseBikeData(detail.value);
      if (d.powerWatts != null) this.lastPowerWatts = d.powerWatts;
      if (d.cadenceRpm != null) this.lastCadenceRpm = d.cadenceRpm;
    }
  }

  async init() {
    const uuids = this.link.serviceUuids();
    if (uuids.includes(BleIds.FTMS_SERVICE)) {
      await this.#initFtms();
    } else if (uuids.includes(BleIds.CPS_SERVICE)) {
      await this.#initCps();
    } else {
      throw new Error(`Neither FTMS (1826) nor CPS (1818) found — services: ${uuids.join(', ')}`);
    }
    await this.#subscribeCsc();
  }

  /**
   * Full FTMS path: subscribe telemetry, claim the Control Point and
   * issue the start command the spec requires before resistance writes.
   */
  async #initFtms() {
    await this.link.enableNotifications(BleIds.FTMS_SERVICE, BleIds.FTMS_INDOOR_BIKE_DATA);
    try { await this.link.enableNotifications(BleIds.FTMS_SERVICE, BleIds.FTMS_STATUS); } catch (_) { /* optional */ }
    // Control Point answers by indication — subscribe so 0x80 response
    // frames (and trainer-initiated rejects) are seen.
    try {
      await this.link.enableNotifications(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, true);
    } catch (_) { /* optional on some stacks */ }

    // 0x2ACC declares which target-setting opcodes the unit actually
    // implements — read it before claiming control so ERG/steering
    // writes never go to a device that would drop them silently.
    this.features = await this.#readFeatures();

    await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, Ftms.writeRequestControl());
    await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, Ftms.writeStart());
    this.#controlKind = ControlKind.FTMS;
  }

  /** FTMS Feature (0x2ACC) — optional char; null keeps quirk defaults. */
  async #readFeatures() {
    try {
      return Ftms.parseFitnessMachineFeatures(
        await this.link.read(BleIds.FTMS_SERVICE, BleIds.FTMS_FEATURE));
    } catch (_) {
      return null;
    }
  }

  /** CPS-only units report watts but accept no commands — read-only. */
  async #initCps() {
    await this.link.enableNotifications(BleIds.CPS_SERVICE, BleIds.CPS_MEASUREMENT);
  }

  async #subscribeCsc() {
    if (!this.link.serviceUuids().includes(BleIds.CSC_SERVICE)) return;
    try { await this.link.enableNotifications(BleIds.CSC_SERVICE, BleIds.CSC_MEASUREMENT); } catch (_) { /* optional */ }
  }

  /**
   * Once a second: resend a control write that never got its 0x80
   * indication, then run the software ERG loop when the trainer has
   * no native target-power opcode.
   */
  async tick() {
    if (this.pendingFrame &&
        Date.now() - this.pendingSinceMs > 1200 && !this.pendingRetried) {
      this.pendingRetried = true;
      try {
        await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, this.pendingFrame, true);
      } catch (_) { /* link may be down */ }
    } else if (this.pendingFrame && this.pendingRetried &&
               Date.now() - this.pendingSinceMs > 3000) {
      this.pendingOpcode = -1;
      this.pendingFrame = null;
    }

    const target = this.ergTargetWatts;
    if (target == null) return;
    const now = Date.now();
    if (now - this.lastErgAdjustMs < 1500 || this.lastCadenceRpm <= 0) return;
    const err = target - this.lastPowerWatts;
    if (Math.abs(err) <= 10) return;
    this.lastErgAdjustMs = now;
    const step = err > 60 ? 3 : err > 20 ? 2 : err > 0 ? 1 : err < -60 ? -3 : err < -20 ? -2 : -1;
    this.ergLevel = Math.max(1, Math.min(this.quirk.maxResistance, this.ergLevel + step));
    await this.#writeResistanceLevel(this.ergLevel);
  }

  async sendControl(cmd) {
    if (this.#controlKind !== ControlKind.FTMS) {
      throw new Error('GenericFtmsTrainer: no FTMS control channel');
    }
    // Resistance-only units throttle writes; hold the latest command
    // until the quiet window has passed instead of dropping it.
    if (this.writeGapMs > 0 && Date.now() - this.lastWriteMs < this.writeGapMs) {
      await new Promise((r) => setTimeout(r, this.writeGapMs - (Date.now() - this.lastWriteMs)));
    }
    const bytes = this.#encodeFtms(cmd);
    if (!bytes) throw new Error(`opcode 0x${cmd.opcode.toString(16)} not supported`);
    this.lastWriteMs = Date.now();
    this.pendingOpcode = cmd.opcode;
    this.pendingFrame = bytes;
    this.pendingSinceMs = this.lastWriteMs;
    this.pendingRetried = false;
    await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, bytes, true);
  }

  /** Writes a device-native resistance level with the per-model encoding. */
  async #writeResistanceLevel(level) {
    const bytes = Ftms.writeResistanceLevel(level, this.quirk.resistanceEncoding);
    this.lastWriteMs = Date.now();
    this.pendingOpcode = Ftms.OP_SET_TARGET_RESISTANCE;
    this.pendingFrame = bytes;
    this.pendingSinceMs = this.lastWriteMs;
    this.pendingRetried = false;
    await this.link.write(BleIds.FTMS_SERVICE, BleIds.FTMS_CONTROL_POINT, bytes, true);
  }

  /** Internal 0–100 percent → device level 1..maxResistance. */
  #percentToLevel(percent) {
    return Math.max(1, Math.min(this.quirk.maxResistance,
      Math.round((percent * this.quirk.maxResistance) / 100)));
  }

  /** Finds the device level whose estimated watts best match target. */
  #levelForWatts(target) {
    const rpm = this.lastCadenceRpm > 0 ? this.lastCadenceRpm : 80;
    let best = 1, bestErr = Infinity;
    for (let l = 1; l <= this.quirk.maxResistance; l++) {
      const e = Math.abs(estimatePower(l, this.quirk.maxResistance, rpm) - target);
      if (e < bestErr) { bestErr = e; best = l; }
    }
    return best;
  }

  #encodeFtms(cmd) {
    switch (cmd.opcode) {
      case Ftms.OP_SET_TARGET_RESISTANCE: {
        if (cmd.params.length < 1) return null;
        const resistance = cmd.params[0] / 2;
        if (this.quirk.resistanceLevelOnly) {
          const level = this.#percentToLevel(resistance);
          this.ergLevel = level;
          return Ftms.writeResistanceLevel(level, this.quirk.resistanceEncoding);
        }
        return Ftms.writeTargetResistance(resistance);
      }
      case Ftms.OP_SET_TARGET_POWER: {
        if (cmd.params.length < 2) return null;
        const watts = cmd.params[0] | (cmd.params[1] << 8);
        if (this.ergCapable) {
          this.ergTargetWatts = null;
          return Ftms.writeTargetPower(watts);
        }
        // No steering path at all → the unit is telemetry-only. Fail
        // the write instead of spamming resistance it also ignores.
        if (!this.steerable) return null;
        // No ERG opcode — park the target and let tick() steer the
        // resistance level toward the measured watts.
        this.ergTargetWatts = watts;
        this.ergLevel = this.#levelForWatts(watts);
        return Ftms.writeResistanceLevel(this.ergLevel, this.quirk.resistanceEncoding);
      }
      case Ftms.OP_SET_TARGET_INCLINATION: {
        if (cmd.params.length < 2) return null;
        const raw = cmd.params[0] | (cmd.params[1] << 8);
        const s = (raw & 0x8000) ? raw - 0x10000 : raw;
        const grade = s / 10;
        if (this.quirk.resistanceLevelOnly) {
          return Ftms.writeResistanceLevel(
            this.#percentToLevel(Ftms.gradeToResistance(grade)), this.quirk.resistanceEncoding);
        }
        return Ftms.writeSimulation(0, grade, 0.004, 0.51);
      }
      case Ftms.OP_SET_INDOOR_BIKE_SIM: {
        if (cmd.params.length < 6) return null;
        const s16 = (o) => {
          const v = cmd.params[o] | (cmd.params[o + 1] << 8);
          return (v & 0x8000) ? v - 0x10000 : v;
        };
        const sim = {
          windSpeedMps: s16(0) / 1000,
          gradePercent: s16(2) / 100,
          crr: cmd.params[4] / 10000,
          cw: cmd.params[5] / 100,
        };
        if (this.quirk.resistanceLevelOnly) {
          return Ftms.writeResistanceLevel(
            this.#percentToLevel(Ftms.gradeToResistance(sim.gradePercent)),
            this.quirk.resistanceEncoding);
        }
        return Ftms.writeSimulation(sim.windSpeedMps, sim.gradePercent, sim.crr, sim.cw);
      }
      case Ftms.OP_REQUEST_CONTROL: return Ftms.writeRequestControl();
      case Ftms.OP_RESET: this.ergTargetWatts = null; return Ftms.writeReset();
      case Ftms.OP_START_RESUME: return Ftms.writeStart();
      case Ftms.OP_STOP_PAUSE: return Ftms.writeStopPause();
      default: return null;
    }
  }
}
