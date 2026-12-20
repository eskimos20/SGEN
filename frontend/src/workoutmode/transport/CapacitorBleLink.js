import { Capacitor } from '@capacitor/core';
import { BleClient } from '@capacitor-community/bluetooth-le';
import { BleLink } from './BleLink';

/**
 * CapacitorBleLink — BleLink implementation backed by
 * @capacitor-community/bluetooth-le for the native Android app.
 * Web Bluetooth does not exist in the Android WebView, so all BLE
 * traffic goes through this plugin when running native.
 *
 * Device identity: `deviceId` is the peripheral's MAC address on
 * Android — stable across sessions, unlike Web Bluetooth's re-minted
 * device.id, which makes pairing records reliable on native.
 *
 * Device pseudo-object (compatible with WebBleLink call sites):
 *   { id: deviceId, name, native: true, uuids?, manufacturerByte? }
 */
export const nativeBleSupported = () =>
  typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();

let initPromise = null;
const ensureInit = () =>
  (initPromise ??= BleClient.initialize({ androidNeverForLocation: true }));

const norm = (u) => String(u).toLowerCase();
const toBytes = (dv) => new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
const toDataView = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export class CapacitorBleLink extends BleLink {
  /** @param {{id: string, name?: string, manufacturerByte?: number|null}} device */
  constructor(device) {
    super();
    this.device = device;
    this.manufacturerByte = device.manufacturerByte ?? null;
    this.services = [];
    this.#subs = [];
  }
  #subs;

  get name() { return this.device.name || 'Unknown'; }
  get address() { return this.device.id; }
  serviceUuids() { return this.services.map((s) => norm(s.uuid)); }

  async connect() {
    await ensureInit();
    this.emitState('CONNECTING');
    await BleClient.connect(this.device.id, () => this.emitState('DISCONNECTED'));
    this.services = await BleClient.getServices(this.device.id);
    this.emitState('READY');
  }

  async disconnect() {
    try { await BleClient.disconnect(this.device.id); } catch (_) { /* already down */ }
    this.emitState('DISCONNECTED');
  }

  async read(serviceUuid, charUuid) {
    const v = await BleClient.read(this.device.id, serviceUuid, charUuid);
    return toBytes(v);
  }

  async write(serviceUuid, charUuid, value, withResponse = true) {
    const dv = toDataView(value);
    if (withResponse) {
      await BleClient.write(this.device.id, serviceUuid, charUuid, dv);
    } else {
      await BleClient.writeWithoutResponse(this.device.id, serviceUuid, charUuid, dv);
    }
  }

  async enableNotifications(serviceUuid, charUuid /*, indicate = false */) {
    await BleClient.startNotifications(this.device.id, serviceUuid, charUuid, (v) => {
      this.emitNotification(serviceUuid, charUuid, toBytes(v));
    });
    this.#subs.push({ serviceUuid: norm(serviceUuid), charUuid: norm(charUuid) });
  }

  hasCharacteristic(serviceUuid, charUuid) {
    const svc = this.services.find((s) => norm(s.uuid) === norm(serviceUuid));
    return !!svc?.characteristics?.some((c) => norm(c.uuid) === norm(charUuid));
  }

  async characteristicUuids(serviceUuid) {
    const svc = this.services.find((s) => norm(s.uuid) === norm(serviceUuid));
    return (svc?.characteristics || []).map((c) => norm(c.uuid));
  }

  /** Drop notification listeners without closing the link — mirrors
   *  WebBleLink.release(), used when a fresh link takes over. */
  async release() {
    for (const s of this.#subs) {
      try { await BleClient.stopNotifications(this.device.id, s.serviceUuid, s.charUuid); } catch (_) { /* link down */ }
    }
    this.#subs = [];
  }

  async teardown() {
    // Disconnect first — same reasoning as WebBleLink: cancel pending
    // ops and free the peripheral's single connection slot.
    await this.disconnect();
    await this.release();
  }
}

/**
 * Stream BLE advertisements into onHit({device, rssi, manufacturerByte}).
 * Returns a handle with .stop().
 */
export async function startNativeScan(optionalServices, onHit) {
  await ensureInit();
  await BleClient.requestLEScan({ services: optionalServices, allowDuplicates: false }, (res) => {
    let manufacturerByte = null;
    const md = res.manufacturerData;
    if (md) {
      const k = Object.keys(md)[0];
      if (k != null && md[k]?.byteLength > 0) manufacturerByte = md[k].getUint8(0);
    }
    const device = {
      id: res.device.deviceId,
      name: res.localName || res.device.name || 'Unknown',
      native: true,
      uuids: res.uuids || [],
      manufacturerByte,
    };
    onHit({ device, rssi: res.rssi ?? -90, manufacturerByte });
  });
  return { stop: () => { BleClient.stopLEScan().catch(() => {}); } };
}
