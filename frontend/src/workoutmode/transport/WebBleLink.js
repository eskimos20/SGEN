/**
 * Web Bluetooth implementation of BleLink — wraps a BluetoothDevice,
 * its GATT server and characteristic notification listeners.
 *
 * Differences from native stacks to be aware of:
 *  - Web Bluetooth has no explicit "discover services" — getPrimaryService
 *    resolves lazily; we enumerate via getPrimaryServices().
 *  - Notifications arrive per-characteristic; we tag each subscription
 *    with its service/char UUIDs for the event stream.
 *  - indicate=true means startNotifications still works — the stack
 *    writes the CCCD itself.
 */
import { BleLink } from './BleLink.js';

export class WebBleLink extends BleLink {
  /**
   * @param {BluetoothDevice} device
   * @param {number|null} manufacturerByte first byte of adv mfg data
   *   (from an inline LE scan) — Click v1 side detection uses it.
   */
  constructor(device, manufacturerByte = null) {
    super();
    this.device = device;
    this.manufacturerByte = manufacturerByte;
    this.server = null;
    this.state = 'DISCONNECTED';
    this.#services = new Map(); // uuid -> BluetoothRemoteGATTService
    this.#subs = [];            // {serviceUuid, charUuid, char, handler}
    device.addEventListener('gattserverdisconnected', () => {
      this.state = 'DISCONNECTED';
      this.emitState(this.state);
    });
  }

  #services;
  #subs;

  get name() { return this.device.name || 'Unknown'; }
  get address() { return this.device.id; }

  serviceUuids() { return [...this.#services.keys()]; }

  async connect() {
    if (this.state === 'READY') return;
    this.state = 'CONNECTING';
    this.emitState(this.state);
    try {
      // Reuse a live link — Chrome may report the device as still
      // connected (e.g. after a detached session) and gatt.connect()
      // would throw even though the link is fine.
      this.server = this.device.gatt?.connected
        ? this.device.gatt
        : await this.#connectWithRetry();
      // Enumerate services up front — drivers query serviceUuids() to
      // pick their protocol, so discovery must complete first.
      let svcs;
      try {
        svcs = await this.server.getPrimaryServices();
      } catch (_) {
        // Stale server handle (e.g. link died but Chrome never fired
        // the event) — drop it and do a real connect instead.
        try { this.device.gatt.disconnect(); } catch (_) { /* already down */ }
        this.server = await this.#connectWithRetry();
        svcs = await this.server.getPrimaryServices();
      }
      for (const s of svcs) this.#services.set(s.uuid.toLowerCase(), s);
      this.state = 'READY';
      this.emitState(this.state);
    } catch (e) {
      this.state = 'DISCONNECTED';
      this.emitState(this.state);
      throw e;
    }
  }

  async disconnect() {
    try { this.device.gatt?.disconnect(); } catch (_) { /* already gone */ }
    this.state = 'DISCONNECTED';
    this.emitState(this.state);
  }

  /**
   * Chrome's "device is no longer in range" is notoriously misleading
   * — it usually means the device is busy. A BLE peripheral accepts a
   * single central, so when the previous session ended abruptly (tab
   * closed, another app held it) the trainer keeps the stale link
   * until its supervision timeout fires (typically 10-30s). Retrying
   * for ~20s with a GATT reset between attempts rides out that window.
   */
  async #connectWithRetry() {
    let lastErr = null;
    const waitsMs = [600, 1000, 1600, 2400, 3200, 4000, 4000];
    for (let attempt = 0; attempt < waitsMs.length + 1; attempt++) {
      try {
        return await this.device.gatt.connect();
      } catch (e) {
        lastErr = e;
        try { this.device.gatt.disconnect(); } catch (_) { /* clear stale state */ }
        if (attempt < waitsMs.length) await new Promise((r) => setTimeout(r, waitsMs[attempt]));
      }
    }
    throw lastErr;
  }

  async #service(uuid) {
    const key = uuid.toLowerCase();
    let svc = this.#services.get(key);
    if (!svc) {
      svc = await this.server.getPrimaryService(key);
      this.#services.set(key, svc);
    }
    return svc;
  }

  async read(serviceUuid, charUuid) {
    const svc = await this.#service(serviceUuid);
    const char = await svc.getCharacteristic(charUuid.toLowerCase());
    const v = await char.readValue();
    return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  }

  async write(serviceUuid, charUuid, value, withResponse = true) {
    const svc = await this.#service(serviceUuid);
    const char = await svc.getCharacteristic(charUuid.toLowerCase());
    if (withResponse && char.properties.write) {
      await char.writeValueWithResponse(value);
    } else {
      await char.writeValueWithoutResponse(value);
    }
  }

  async enableNotifications(serviceUuid, charUuid, indicate = false) {
    const svc = await this.#service(serviceUuid);
    const char = await svc.getCharacteristic(charUuid.toLowerCase());
    const handler = (ev) => {
      const v = ev.target.value;
      this.emitNotification(serviceUuid, charUuid,
        new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    };
    char.addEventListener('characteristicvaluechanged', handler);
    await char.startNotifications();
    this.#subs.push({ serviceUuid, charUuid, char, handler });
  }

  hasCharacteristic(serviceUuid, charUuid) {
    const svc = this.#services.get(serviceUuid.toLowerCase());
    if (!svc) return false;
    // Characteristic enumeration is async in Web BLE; drivers use this
    // only for vendor-service checks which pass at service level, so a
    // service hit is treated as sufficient here.
    return true;
  }

  async characteristicUuids(serviceUuid) {
    try {
      const svc = await this.#service(serviceUuid);
      const chars = await svc.getCharacteristics();
      return chars.map((c) => c.uuid.toLowerCase());
    } catch (_) {
      return [];
    }
  }

  /** Strip notification listeners WITHOUT dropping the GATT link —
   *  used when a fresh link for the same device takes over (the
   *  connection is shared, so disconnecting would kill the new link). */
  async release() {
    for (const s of this.#subs) {
      try {
        s.char.removeEventListener('characteristicvaluechanged', s.handler);
        await s.char.stopNotifications();
      } catch (_) { /* link already down */ }
    }
    this.#subs = [];
  }

  async teardown() {
    // Disconnect FIRST — gatt.disconnect() cancels pending ops and
    // frees the peripheral immediately. Awaiting stopNotifications
    // before this can hang forever on a lost link, leaving the GATT
    // connection (and the trainer's single slot) stuck open.
    await this.disconnect();
    await this.release();
  }
}

/** Whether this browser can do BLE at all (Chrome/Edge/Opera + HTTPS). */
export const webBleSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

/**
 * In-session device cache — every BluetoothDevice the page has ever
 * held (picker, scan or grant list) is kept here. A cached device's
 * `gatt.connect()` needs NO user gesture, which is what lets
 * remembered devices reconnect silently after a route change even on
 * Chrome builds where `getDevices()` is unsupported or empty.
 */
const deviceCache = new Map(); // device.id -> BluetoothDevice

export const cacheDevice = (device) => { if (device) deviceCache.set(device.id, device); };
export const cachedDevice = (id) => deviceCache.get(id) || null;
/** Chrome may mint a fresh device.id between page loads — matching
 *  by advertised name keeps remembered devices resolvable anyway. */
export const cachedDeviceByName = (name) =>
  name ? [...deviceCache.values()].find((d) => d.name === name) || null : null;

/**
 * Previously-granted devices (Chrome 85+, behind the experimental
 * flag on many builds). Returns [] where the API is missing or no
 * grants exist — never throws.
 */
export async function grantedDevices() {
  if (!webBleSupported() || !navigator.bluetooth.getDevices) return [];
  try {
    const devices = await navigator.bluetooth.getDevices();
    devices.forEach(cacheDevice);
    return devices;
  } catch (_) { return []; }
}

/**
 * Interactive picker — must be called from a user gesture.
 * With no `filters` the picker lists every device; a name filter
 * narrows it to a remembered device being reconnected.
 */
export async function requestDevice(optionalServices, filters = null) {
  const opts = { optionalServices };
  if (filters?.length) opts.filters = filters;
  else opts.acceptAllDevices = true;
  const device = await navigator.bluetooth.requestDevice(opts);
  cacheDevice(device);
  return device;
}

/**
 * Set once a requestLEScan permission prompt resolves as canceled.
 * Linux's old permissions backend can't grant scan access at all —
 * the prompt fails no matter what the user picks — so after one
 * denial we stop offering inline scan and use the picker instead.
 */
let leScanBroken = false;

/** Chrome supports inline scanning without the native picker. */
export const leScanSupported = () =>
  !leScanBroken && webBleSupported() && typeof navigator.bluetooth.requestLEScan === 'function';

/**
 * Inline scan — delivers advertisement events instead of opening the
 * browser's device picker. `onDevice` fires per discovered
 * BluetoothDevice with {device, rssi, manufacturerData}; call
 * `scan.stop()` to end. Requires the experimental Web Bluetooth flag
 * on Chrome.
 */
export async function startInlineScan(optionalServices, onDevice) {
  const handler = (ev) => {
    cacheDevice(ev.device);
    const manufacturerData = ev.manufacturerData?.size
      ? ev.manufacturerData.get([...ev.manufacturerData.keys()][0])
      : null;
    onDevice({
      device: ev.device,
      rssi: ev.rssi,
      manufacturerByte: manufacturerData ? new Uint8Array(manufacturerData.buffer)[0] : null,
    });
  };
  navigator.bluetooth.addEventListener('advertisementreceived', handler);
  let scan;
  try {
    scan = await navigator.bluetooth.requestLEScan({
      acceptAllAdvertisements: true,
      keepRepeatedDevices: false,
      optionalServices,
    });
  } catch (e) {
    navigator.bluetooth.removeEventListener('advertisementreceived', handler);
    // A denied scan permission never becomes grantable on retry —
    // remember it so leScanSupported() routes future scans to the picker.
    if (e.name === 'NotAllowedError' || /canceled|denied/i.test(e.message || '')) leScanBroken = true;
    throw e;
  }
  return {
    stop() {
      navigator.bluetooth.removeEventListener('advertisementreceived', handler);
      try { scan.stop(); } catch (_) { /* already stopped */ }
    },
  };
}
