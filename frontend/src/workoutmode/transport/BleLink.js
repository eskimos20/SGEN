/**
 * Transport-agnostic BLE link contract — the interface every device
 * driver speaks to regardless of whether the physical link is Web
 * Bluetooth, DirCon-over-WebSocket, or something else.
 *
 * Port of GearLink BleLink.kt's shape: connection state, notification
 * events, read/write/subscribe as async operations.
 *
 * Events emitted via #emit:
 *   {type:'notification', serviceUuid, charUuid, value:Uint8Array}
 *   {type:'state', state: 'DISCONNECTED'|'CONNECTING'|'READY'}
 */
export class BleLink extends EventTarget {
  /** @returns {string} advertised device name */
  get name() { throw new Error('abstract'); }

  /** @returns {string} stable identity used for pairing records */
  get address() { throw new Error('abstract'); }

  /** @returns {string[]} service UUIDs discovered on the device */
  serviceUuids() { throw new Error('abstract'); }

  /** @returns {Promise<void>} resolves when GATT is ready */
  async connect() { throw new Error('abstract'); }

  async disconnect() { throw new Error('abstract'); }

  async read(serviceUuid, charUuid) { throw new Error('abstract'); }

  /** @param {Uint8Array} value @param {boolean} withResponse */
  async write(serviceUuid, charUuid, value, withResponse = true) { throw new Error('abstract'); }

  /**
   * Subscribe to a characteristic's notifications (or indications —
   * @param {boolean} indicate picks CCCD value 0x02 instead of 0x01).
   */
  async enableNotifications(serviceUuid, charUuid, indicate = false) { throw new Error('abstract'); }

  hasCharacteristic(serviceUuid, charUuid) {
    return false; // transports that can enumerate chars override
  }

  /**
   * Characteristic UUIDs within a service — needed by drivers that
   * pick chars by tail id (Zwift fc82). Transports that can enumerate
   * return the real list; others return [].
   */
  async characteristicUuids(serviceUuid) {
    return [];
  }

  #emit(detail) {
    this.dispatchEvent(new CustomEvent('ble', { detail }));
  }

  emitNotification(serviceUuid, charUuid, value) {
    this.#emit({ type: 'notification', serviceUuid, charUuid, value });
  }

  emitState(state) {
    this.#emit({ type: 'state', state });
  }
}
