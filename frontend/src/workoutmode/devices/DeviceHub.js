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
  #holdDecoder;
  #holdTimer;
  constructor(telemetry) {
    super();
    this.telemetry = telemetry;
    this.devices = new Map();   // address -> {link, role, trainer?, decoder?, csc}
    this.takenSides = new Set();
    this.hasClickV1 = false;
    this.trainer = null;
    this.#holdDecoder = null;
    this.#holdTimer = null;
    this.ergSession = null;    // set by the page when a workout starts
  }

  /** Attach a connected link — classify, init the driver, subscribe. */
  async attach(link, riderWeightKg) {
    // Same address already attached — the stale entry goes, but do
    // NOT disconnect its link: Chrome shares one GATT connection per
    // peripheral, and the new link (already connected in attachBle)
    // uses that very connection — disconnecting would kill it.
    if (this.devices.has(link.address)) {
      const old = this.devices.get(link.address);
      try { old.link.removeEventListener?.('ble', old.bleHandler); } catch (_) { /* noop */ }
      try { await old.link.release?.(); } catch (_) { /* listeners only */ }
      this.#forgetEntry(link.address, old);
    }
    const services = link.serviceUuids();
    const role = classifyDevice(link.name, services);
    const entry = { link, role, name: link.name, state: 'READY' };
    this.devices.set(link.address, entry);

    entry.bleHandler = (e) => this.#onEvent(link.address, e.detail);
    link.addEventListener('ble', entry.bleHandler);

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
    // Remove BEFORE the slow teardown — a racing attach for the same
    // address must not be clobbered by a late devices.delete.
    this.#forgetEntry(address, entry);
    this.#emitDevices();
    try { entry.link.removeEventListener?.('ble', entry.bleHandler); } catch (_) { /* noop */ }
    try { await entry.link.teardown?.() ?? entry.link.disconnect(); } catch (_) { /* already down */ }
  }

  #forgetEntry(address, entry) {
    if (entry.side && entry.side !== 'NONE') this.takenSides.delete(entry.side);
    if (entry.trainer === this.trainer) this.trainer = null;
    this.devices.delete(address);
  }

  async detachAll() {
    this.#stopHold();
    this.#holdDecoder = null;
    for (const address of [...this.devices.keys()]) await this.detach(address);
  }

  /** Apply a decoded controller event — shifts trim the ERG target.
   *  A press edge steps ±1 W immediately; while the decoder reports
   *  the button held (it streams frames) the shift repeats every
   *  300 ms. The repeat ends on release — or if frames stop for
   *  800 ms, which also covers links dying mid-hold. */
  onControllerEvent(ev, decoder) {
    const dir = ev.shift === Shift.UP ? 'UP' : ev.shift === Shift.DOWN ? 'DOWN' : Shift.NONE;
    if (dir !== Shift.NONE) {
      this.#applyBias(dir === 'UP' ? 1 : -1);
      this.#holdDecoder = decoder;
      this.#stopHold();
      this.#holdTimer = setInterval(() => {
        const held = this.#holdDecoder?.held ?? Shift.NONE;
        const silent = Date.now() - (this.#holdDecoder?.lastFrameMs ?? 0) > 800;
        if (held === Shift.NONE || silent) {
          this.#stopHold();
          this.#holdDecoder = null;
          return;
        }
        this.#applyBias(held === Shift.UP ? 1 : -1);
      }, 300);
    }
    if (ev.batteryPercent != null) {
      this.dispatchEvent(new CustomEvent('battery', { detail: { percent: ev.batteryPercent } }));
    }
  }

  #applyBias(delta) {
    this.ergSession?.adjustBias(delta);
    this.dispatchEvent(new CustomEvent('shift', {
      detail: { direction: delta > 0 ? 'UP' : 'DOWN' },
    }));
  }

  #stopHold() {
    if (this.#holdTimer) { clearInterval(this.#holdTimer); this.#holdTimer = null; }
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
          this.onControllerEvent(ev, entry.decoder);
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
