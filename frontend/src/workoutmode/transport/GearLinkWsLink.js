/**
 * GearLink WebSocket transport — a BleLink whose physical side lives
 * inside a running GearLink daemon on the user's LAN.
 *
 * Browsers cannot open raw TCP (DirCon) or BLE — the GearLink daemon
 * can do both. This link speaks a small JSON protocol over ws:// that
 * mirrors the DirCon/GATT semantics:
 *
 *   → {cmd:'connect',  address}
 *   → {cmd:'write',    service, char, data:<base64>, withResponse}
 *   → {cmd:'subscribe',service, char, indicate}
 *   ← {event:'notification', service, char, data:<base64>}
 *   ← {event:'state',        state:'READY'|'DISCONNECTED'|'CONNECTING'}
 *
 * The daemon handles device discovery separately (scan is a hub-level
 * call, not per-link).
 */
import { BleLink } from './BleLink.js';

const b64enc = (bytes) => btoa(String.fromCharCode(...bytes));
const b64dec = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export class GearLinkWsLink extends BleLink {
  /**
   * @param {WebSocket} ws    open socket to the daemon
   * @param {Object} device   {address, name, services:[uuid…]}
   */
  constructor(ws, device) {
    super();
    this.ws = ws;
    this.device = device;
    this.state = 'DISCONNECTED';
    this.#services = new Set((device.services || []).map((s) => s.toLowerCase()));
    ws.addEventListener('message', (e) => this.#onMessage(e));
    ws.addEventListener('close', () => this.#onClose());
  }

  #services;

  get name() { return this.device.name || 'Unknown'; }
  get address() { return this.device.address; }
  serviceUuids() { return [...this.#services]; }

  async connect() {
    this.state = 'CONNECTING';
    this.emitState(this.state);
    this.#send({ cmd: 'connect', address: this.device.address });
    // The daemon replies {event:'state', state:'READY'} — awaited by
    // the caller through the link's state event.
  }

  async disconnect() {
    this.#send({ cmd: 'disconnect', address: this.device.address });
    this.state = 'DISCONNECTED';
    this.emitState(this.state);
  }

  async read(serviceUuid, charUuid) {
    return new Promise((resolve, reject) => {
      const id = Math.random().toString(36).slice(2);
      const onMsg = (e) => {
        const m = JSON.parse(e.data);
        if (m.replyTo === id && m.event === 'read') {
          this.ws.removeEventListener('message', onMsg);
          resolve(b64dec(m.data));
        } else if (m.replyTo === id && m.event === 'error') {
          this.ws.removeEventListener('message', onMsg);
          reject(new Error(m.message || 'read failed'));
        }
      };
      this.ws.addEventListener('message', onMsg);
      this.#send({ cmd: 'read', id, address: this.device.address, service: serviceUuid, char: charUuid });
      setTimeout(() => { this.ws.removeEventListener('message', onMsg); reject(new Error('read timeout')); }, 10000);
    });
  }

  async write(serviceUuid, charUuid, value, withResponse = true) {
    this.#send({
      cmd: 'write', address: this.device.address,
      service: serviceUuid, char: charUuid,
      data: b64enc(value), withResponse,
    });
  }

  async enableNotifications(serviceUuid, charUuid, indicate = false) {
    this.#send({
      cmd: 'subscribe', address: this.device.address,
      service: serviceUuid, char: charUuid, indicate,
    });
  }

  hasCharacteristic(serviceUuid, charUuid) {
    return this.#services.has(serviceUuid.toLowerCase());
  }

  // ── wire ────────────────────────────────────────────────────────

  #send(obj) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }

  #onMessage(e) {
    let m;
    try { m = JSON.parse(e.data); } catch (_) { return; }
    if (m.address && m.address !== this.device.address) return;
    switch (m.event) {
      case 'notification':
        this.emitNotification(m.service, m.char, b64dec(m.data));
        break;
      case 'state':
        this.state = m.state;
        this.emitState(this.state);
        break;
      default:
        break;
    }
  }

  #onClose() {
    this.state = 'DISCONNECTED';
    this.emitState(this.state);
  }

  async teardown() { await this.disconnect(); }
}

/**
 * Scan against the daemon — returns device records {address, name,
 * services, transport:'dircon'|'ble'} discovered over both transports.
 */
export function wsScan(wsUrl, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const devices = [];
    const timer = setTimeout(() => { ws.close(); resolve({ ws: null, devices }); }, timeoutMs);
    ws.onopen = () => ws.send(JSON.stringify({ cmd: 'scan' }));
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch (_) { return; }
      if (m.event === 'device') devices.push(m.device);
      if (m.event === 'scanDone') { clearTimeout(timer); resolve({ ws, devices }); }
    };
    ws.onerror = () => { clearTimeout(timer); try { ws.close(); } catch (_) {} reject(new Error('GearLink daemon unreachable')); };
  });
}
