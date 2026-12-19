/**
 * DeviceHub — owns the set of attached devices for one user session.
 *
 * Roles: 'trainer' | 'controller' | 'hr'
 * One hub wires each device to its role handler:
 *  - trainer → driver instance (GenericFtms/Wahoo/Tacx…) feeding telemetry
 *  - controller → ZapDecoder producing shift events → ErgSession bias
 *  - hr → heart-rate samples
 *
 * Events:
 *   'devices' — roster changed (attach/detach/state)
 *   'telemetry' — merged metrics update
 *   'shift' — controller shift event {direction: 'UP'|'DOWN'}
 */
import { BleIds } from '../protocol/BleIds.js';
import { ZapDecoder, sideFor, Shift } from '../protocol/ZapDecoder.js';
import { parseBikeData, parsePowerMeasurement, cadenceFromCrank } from '../protocol/FtmsCodec.js';
import { CscDecoder, parseHeartRate } from '../protocol/CscCodec.js';
import { parseDataPage, parseGeneralFePage } from '../protocol/TacxCodec.js';
import { createTrainer } from '../trainer/TrainerFactory.js';
import { classifyDevice } from './DeviceClassifier.js';
import { ZwiftControllerDevice } from './ZwiftControllerDevice.js';

export class DeviceHub extends EventTarget {
  constructor(telemetry) {
    super();
    this.telemetry = telemetry;
    this.devices = new Map();   // address -> {link, role, trainer?, decoder?, csc}
    this.takenSides = new Set();
    this.hasClickV1 = false;
    this.trainer = null;
    this.ergSession = null;    // set by the page when a workout starts
  }

  /** Attach a connected link — classify, init the driver, subscribe. */
  async attach(link, riderWeightKg) {
    const services = link.serviceUuids();
    const role = classifyDevice(link.name, services);
    const entry = { link, role, name: link.name, state: 'READY' };
    this.devices.set(link.address, entry);

    link.addEventListener('ble', (e) => this.#onEvent(link.address, e.detail));

    if (role === 'trainer') {
      const trainer = createTrainer(link, riderWeightKg);
      await trainer.init();
      entry.trainer = trainer;
      if (!this.trainer) this.trainer = trainer;
      // A trainer exposing the standard HR service doubles as the HR
      // source unless a dedicated belt is attached.
      if (services.includes(BleIds.HR_SERVICE) && ![...this.devices.values()].some((d) => d.role === 'hr')) {
        try { await link.enableNotifications(BleIds.HR_SERVICE, BleIds.HR_MEASUREMENT); } catch (_) { /* optional */ }
      }
    } else if (role === 'controller') {
      const side = sideFor(entry.link.manufacturerByte ?? null, this.hasClickV1, this.takenSides);
      if (side !== 'NONE') this.takenSides.add(side);
      else this.hasClickV1 = true;
      entry.decoder = new ZapDecoder(side);
      entry.side = side;
      // Handshake picks the legacy ZAP or fc82 service — whichever the
      // firmware actually exposes — and starts the async stream.
      entry.zwiftDevice = new ZwiftControllerDevice(link);
      entry.asyncChar = await entry.zwiftDevice.init();
    } else if (role === 'hr') {
      await link.enableNotifications(BleIds.HR_SERVICE, BleIds.HR_MEASUREMENT);
    }

    this.#emitDevices();
    return entry;
  }

  async detach(address) {
    const entry = this.devices.get(address);
    if (!entry) return;
    if (entry.side && entry.side !== 'NONE') this.takenSides.delete(entry.side);
    if (entry.trainer === this.trainer) this.trainer = null;
    try { await entry.link.teardown?.() ?? entry.link.disconnect(); } catch (_) { /* already down */ }
    this.devices.delete(address);
    this.#emitDevices();
  }

  async detachAll() {
    for (const address of [...this.devices.keys()]) await this.detach(address);
  }

  /** Apply a decoded controller event — shifts trim the ERG target. */
  onControllerEvent(ev) {
    if (ev.shift === Shift.UP || ev.shift === Shift.DOWN) {
      const dir = ev.shift === Shift.UP ? 'UP' : 'DOWN';
      this.ergSession?.adjustBias(dir === 'UP' ? 5 : -5);
      this.dispatchEvent(new CustomEvent('shift', { detail: { direction: dir } }));
    }
    if (ev.batteryPercent != null) {
      this.dispatchEvent(new CustomEvent('battery', { detail: { percent: ev.batteryPercent } }));
    }
  }

  // ── internal ────────────────────────────────────────────────────

  #onEvent(address, detail) {
    const entry = this.devices.get(address);
    if (!entry) return;
    if (detail.type === 'state' && detail.state === 'DISCONNECTED') {
      entry.state = 'DISCONNECTED';
      this.#emitDevices();
      return;
    }
    if (detail.type !== 'notification') return;
    this.#routeNotification(entry, detail);
  }

  #routeNotification(entry, { charUuid, value }) {
    const char = charUuid.toLowerCase();
    switch (char) {
      case BleIds.FTMS_INDOOR_BIKE_DATA: {
        const d = parseBikeData(value);
        this.telemetry.update({
          powerWatts: d.powerWatts ?? undefined,
          cadenceRpm: d.cadenceRpm ?? undefined,
          speedKmh: d.speedKmh ?? undefined,
          heartRate: d.heartRate ?? undefined,
          distanceMeters: d.distanceMeters ?? undefined,
          resistance: d.resistanceLevel ?? undefined,
        });
        break;
      }
      case BleIds.CPS_MEASUREMENT: {
        const p = parsePowerMeasurement(value);
        if (!p) break;
        const patch = { powerWatts: p.powerWatts };
        if (p.crankRevs != null && entry.crankPrev) {
          const rpm = cadenceFromCrank(entry.crankPrev.revs, entry.crankPrev.time,
            p.crankRevs, p.crankTime1024);
          if (rpm != null) patch.cadenceRpm = rpm;
        }
        entry.crankPrev = p.crankRevs != null ? { revs: p.crankRevs, time: p.crankTime1024 } : entry.crankPrev;
        this.telemetry.update(patch);
        break;
      }
      case BleIds.CSC_MEASUREMENT: {
        if (!entry.csc) entry.csc = new CscDecoder();
        const m = entry.csc.parse(value);
        const patch = {};
        if (m.cadenceRpm != null) patch.cadenceRpm = m.cadenceRpm;
        if (m.speedKmh != null) patch.speedKmh = m.speedKmh;
        if (Object.keys(patch).length) this.telemetry.update(patch);
        break;
      }
      case BleIds.HR_MEASUREMENT: {
        const bpm = parseHeartRate(value);
        if (bpm != null) this.telemetry.update({ heartRate: bpm });
        break;
      }
      case BleIds.TACX_UART_RX: {
        // Tacx Neo keeps speed/HR off FTMS entirely — they stream as
        // FE-C pages on the proprietary UART notify channel instead.
        const page = parseDataPage(value);
        const fe = page ? parseGeneralFePage(page.payload) : null;
        if (!fe) break;
        const patch = {};
        if (fe.speedKmh != null) patch.speedKmh = fe.speedKmh;
        if (fe.heartRate != null) patch.heartRate = fe.heartRate;
        if (fe.distanceMeters != null) patch.distanceMeters = fe.distanceMeters;
        if (Object.keys(patch).length) this.telemetry.update(patch);
        break;
      }
      default: {
        // Zwift async channel — the char is resolved per-device at init
        // (legacy ZAP or fc82 tail scheme).
        if (entry.decoder && char === entry.asyncChar?.toLowerCase()) {
          const ev = entry.decoder.feed(value);
          this.onControllerEvent(ev);
        }
        break;
      }
    }
  }

  #emitDevices() {
    this.dispatchEvent(new CustomEvent('devices', {
      detail: [...this.devices.values()].map((d) => ({
        address: d.link.address, name: d.name, role: d.role,
        side: d.side, state: d.state,
      })),
    }));
  }
}
