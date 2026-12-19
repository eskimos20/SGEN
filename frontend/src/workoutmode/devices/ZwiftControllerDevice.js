/**
 * ZwiftControllerDevice — port of GearLink ZwiftClickDevice.
 *
 * Handshake: subscribe to async events and sync indications, then
 * send the RideOn greeting that makes the controller start talking.
 *
 * Older firmware exposes the 19ca "ZAP" service; newer Play/Click
 * firmware replaces it with the fc82 hub service. The tail scheme
 * (0002 async, 0003 write, 0004 sync) is identical on both.
 */
import { BleIds, RIDE_ON, ZwiftTail } from '../protocol/BleIds.js';

const zwiftTailUuid = (short) =>
  `0000${short.toString(16).padStart(4, '0')}-19ca-4651-86e5-fa29dcdd09d1`;

const bleTailUuid = (short) =>
  `0000${short.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;

/** Pick the characteristic whose 16-bit tail matches (any base). */
function characteristicByTail(charUuids, tail) {
  const hexTail = tail.toString(16).padStart(4, '0');
  return charUuids.find((u) => u.startsWith(`0000${hexTail}-`) || u === bleTailUuid(tail)) || null;
}

export class ZwiftControllerDevice {
  /** @param {import('../transport/BleLink.js').BleLink} link */
  constructor(link) {
    this.link = link;
    this.svcUuid = BleIds.ZWIFT_SERVICE;
    this.asyncChar = BleIds.ZWIFT_ASYNC;
    this.writeChar = BleIds.ZWIFT_SYNC_RX;
    this.syncChar = BleIds.ZWIFT_SYNC_TX;
  }

  /**
   * Negotiate service + characteristics and start the event stream.
   * @returns {Promise<string>} the async char to feed into ZapDecoder
   */
  async init() {
    const services = this.link.serviceUuids().map((s) => s.toLowerCase());

    if (services.includes(BleIds.ZWIFT_SERVICE)) {
      // Legacy ZAP service — fixed chars already set in constructor.
    } else if (services.includes(BleIds.ZWIFT_RIDE_SERVICE)) {
      this.svcUuid = BleIds.ZWIFT_RIDE_SERVICE;
      const chars = await this.link.characteristicUuids(this.svcUuid);
      this.asyncChar = characteristicByTail(chars, ZwiftTail.ASYNC);
      this.writeChar = characteristicByTail(chars, ZwiftTail.WRITE);
      this.syncChar = characteristicByTail(chars, ZwiftTail.SYNC);
      if (!this.asyncChar || !this.writeChar || !this.syncChar) {
        // Fall back to the canonical tail ids when enumeration failed —
        // several bridges only report service-level UUIDs.
        this.asyncChar ||= zwiftTailUuid(ZwiftTail.ASYNC);
        this.writeChar ||= bleTailUuid(ZwiftTail.WRITE);
        this.syncChar ||= bleTailUuid(ZwiftTail.SYNC);
      }
    } else {
      throw new Error('no Zwift controller service');
    }

    await this.link.enableNotifications(this.svcUuid, this.asyncChar);
    try { await this.link.enableNotifications(this.svcUuid, this.syncChar, true); } catch (_) { /* optional */ }
    try { await this.link.write(this.svcUuid, this.writeChar, RIDE_ON, false); } catch (_) { /* greeting best effort */ }
    return this.asyncChar;
  }
}
