/**
 * Stateful decoder for Zwift's controller family — Click v1/v2,
 * Play controllers and the Ride bar. One instance per connected
 * device: edge detection must not leak between a left and right
 * controller.
 *
 * Port of GearLink ZapDecoder.kt — same frame layouts, masks and
 * edge semantics.
 */
import { ZwiftMsg } from './BleIds.js';
import * as Wire from './WireCodec.js';

export const Side = Object.freeze({ NONE: 'NONE', LEFT: 'LEFT', RIGHT: 'RIGHT' });
export const Shift = Object.freeze({ NONE: 'NONE', UP: 'UP', DOWN: 'DOWN' });

// Pad positions inside the Ride button map.
export const PAD = Object.freeze({
  L_LEFT: 0x00001, L_UP: 0x00002, L_RIGHT: 0x00004, L_DOWN: 0x00008,
  R_A: 0x00010, R_B: 0x00020, R_Y: 0x00040, R_Z: 0x00080,
  L_SHIFT_U: 0x00100, L_SHIFT_D: 0x00200, L_PWR_U: 0x00400, L_PWR: 0x00800,
  R_SHIFT_U: 0x01000, R_SHIFT_D: 0x02000, R_PWR_U: 0x04000, R_PWR: 0x08000,
  R_ONOFF: 0x20000,
  ALL: 0x3ffff, L_ALL: 0x00fff, R_ALL: 0x3f000,
  L_AUX: 0x00f00, R_AUX: 0x1f000,
});

const PADDLE_THRESHOLD = 90;
const PADDLE_THRESHOLD_PLAY = 100;

/** One decoded frame. */
export class ControllerEvent {
  constructor({ shift = Shift.NONE, mask = 0, paddle = 0, analog = [],
                rawMap = -1, batteryPercent = null, repeated = false, raw = null } = {}) {
    this.shift = shift;
    this.mask = mask;
    this.paddle = paddle;
    this.analog = analog;
    this.rawMap = rawMap;
    this.batteryPercent = batteryPercent;
    this.repeated = repeated;
    this.raw = raw;
  }
}

/**
 * The advertised manufacturer byte decides which controller a Zwift
 * device is: 3/7 are left-side markers, 11 is the original Click,
 * anything else fills left then right.
 */
export function sideFor(byte, hasClickV1, taken) {
  if (byte === 3 || byte === 7) return Side.LEFT;
  if (byte === 11) return Side.NONE;
  if (byte == null && !hasClickV1) return Side.NONE;
  return taken.has(Side.LEFT) ? Side.RIGHT : Side.LEFT;
}

export class ZapDecoder {
  #mask = 0;
  #paddle = 0;

  constructor(side = Side.NONE) {
    this.side = side;
    this.heldShift = Shift.NONE;
    this.heldSinceMs = 0;
    this.lastFrameMs = 0;
  }

  /** The shift direction the device is currently asserting. */
  get held() { return this.heldShift; }

  feed(data) {
    const d = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (d.length === 0) return new ControllerEvent({ raw: d });
    this.lastFrameMs = Date.now();
    switch (d[0]) {
      case ZwiftMsg.CLICK: return this.#click(d);
      case ZwiftMsg.PLAY: return this.#play(d);
      case ZwiftMsg.RIDE: return this.#ride(d);
      case ZwiftMsg.BATTERY: return new ControllerEvent({ batteryPercent: this.#battery(d), raw: d });
      default: return new ControllerEvent({ raw: d });
    }
  }

  releaseShift() {
    this.heldShift = Shift.NONE;
    this.heldSinceMs = 0;
  }

  /** Synthesizes a repeat event for a held shifter. */
  repeatEvent() {
    return new ControllerEvent({
      shift: this.heldShift, mask: this.#mask, paddle: this.#paddle,
      repeated: true, raw: new Uint8Array([ZwiftMsg.CLICK]),
    });
  }

  // 0x37 — Click. v1 sends protobuf fields, v2 a fixed 5-byte
  // layout; both put the plus value at offset 2 and minus at 4.
  #click(d) {
    let plus, minus;
    if (d.length === 5) {
      plus = d[2] === 0;
      minus = d[4] === 0;
    } else {
      const f = Wire.fields(d.slice(1));
      plus = fieldOn(f, 1);
      minus = fieldOn(f, 2);
    }
    const held = plus ? Shift.UP : minus ? Shift.DOWN : Shift.NONE;
    const m = held === Shift.UP ? PAD.R_SHIFT_U : held === Shift.DOWN ? PAD.R_SHIFT_D : 0;
    return this.#edge(m, 0, held, d);
  }

  // 0x07 — Play controller.
  #play(d) {
    const n = bestNotification(d);
    let m = 0;
    let paddleNow = 0;

    if (n) {
      const right = n.rightSide;
      if (n.button2) m |= right ? PAD.R_Y : PAD.L_UP;
      if (n.button3) m |= right ? PAD.R_Z : PAD.L_LEFT;
      if (n.button4) m |= right ? PAD.R_A : PAD.L_RIGHT;
      if (n.button5) m |= right ? PAD.R_B : PAD.L_DOWN;
      if (n.shoulder) m |= right ? PAD.R_PWR_U : PAD.L_PWR_U;
      if (n.power) m |= right ? PAD.R_PWR : PAD.L_PWR;
      if (Math.abs(n.steerBrake) >= PADDLE_THRESHOLD_PLAY) paddleNow = right ? 100 : -100;
    }

    let held = Shift.NONE;
    if (d.length > 5 && d[d.length - 5] === 0x40 && d[d.length - 3] === 0x01) {
      const marker = d[d.length - 4];
      if (marker === 0xc8 && this.side === Side.LEFT) { held = Shift.UP; m |= PAD.L_SHIFT_U; }
      if (marker === 0xc7 && this.side === Side.RIGHT) { held = Shift.DOWN; m |= PAD.R_SHIFT_D; }
    } else if (d.length > 14 && d[11] === 0x30 && d[12] === 0x00) {
      if (this.side === Side.LEFT) { held = Shift.UP; m |= PAD.L_SHIFT_U; }
      else { held = Shift.DOWN; m |= PAD.R_SHIFT_D; }
    }
    return this.#edge(m, paddleNow, held, d);
  }

  // 0x23 — Ride bar (and Play firmware that speaks it).
  #ride(d) {
    let buttonMap = -1;
    let leftAnalog = 0, rightAnalog = 0, ownAnalog = 0, peerAnalog = 0;
    let analogSeen = false;
    const analogs = [];

    for (const f of Wire.fields(d.slice(1))) {
      if (f.number === 1 && f.wire === 0) {
        buttonMap = f.value;
      } else if ((f.number === 2 || f.number === 3) && f.wire === 2 && f.bytes) {
        const g = analogGroup(f.bytes);
        if (g) {
          analogSeen = true;
          if (this.side === Side.NONE) {
            analogs.push(g);
            if (g.loc === 0) leftAnalog = g.value; else rightAnalog = g.value;
          } else if (this.side === Side.LEFT) {
            if (g.loc <= 1) analogs.push(g);
            if (g.loc === 0) ownAnalog = g.value; else peerAnalog = g.value;
          } else {
            if (g.loc === 0) { analogs.push(g); ownAnalog = g.value; }
          }
        }
      }
    }

    let m = 0;
    let paddleNow = 0;
    let marked = Shift.NONE;

    if (buttonMap >= 0) {
      m = (~buttonMap) & PAD.ALL;
      if (this.side === Side.RIGHT) m &= PAD.R_ALL;
    } else {
      // Raw-byte fallback for frames without a decodable map.
      if (d.length > 12) {
        if (d[12] === 0xc8 && this.side === Side.LEFT) marked = Shift.UP;
        if (d[12] === 0xc7 && this.side === Side.RIGHT) marked = Shift.DOWN;
      }
      if (marked === Shift.NONE && d.length > 19 && d[18] === 0xc8) marked = Shift.UP;
      if (marked === Shift.NONE && d.length > 3) {
        const b3 = d[3];
        if (b3 === 0xdf || b3 === 0xbf) marked = Shift.UP;
        if (b3 === 0xfd || b3 === 0xfb) marked = Shift.DOWN;
      }
      if (marked === Shift.NONE && d.length > 5) {
        const b4 = d[4];
        if (b4 === 0xfd || b4 === 0xfb) marked = Shift.DOWN;
      }
    }

    if (analogSeen) {
      if (this.side === Side.NONE) {
        if (Math.abs(leftAnalog) >= PADDLE_THRESHOLD) paddleNow = -100;
        if (Math.abs(rightAnalog) >= PADDLE_THRESHOLD) paddleNow = 100;
      } else {
        const v = Math.abs(ownAnalog) >= Math.abs(peerAnalog) ? ownAnalog : peerAnalog;
        if (Math.abs(v) >= PADDLE_THRESHOLD) paddleNow = Math.max(-100, Math.min(100, v));
      }
    }

    const held = marked !== Shift.NONE ? marked
      : this.side !== Side.NONE && (m & PAD.L_AUX) !== 0 ? Shift.DOWN
      : this.side !== Side.NONE && (m & PAD.R_AUX) !== 0 ? Shift.UP
      : (m & (PAD.L_SHIFT_U | PAD.L_SHIFT_D)) !== 0 ? Shift.DOWN
      : (m & (PAD.R_SHIFT_U | PAD.R_SHIFT_D)) !== 0 ? Shift.UP
      : Shift.NONE;

    const ev = this.#edge(m, paddleNow, held, d);
    ev.analog = analogs;
    ev.rawMap = buttonMap;
    return ev;
  }

  #edge(newMask, newPaddle, held, d) {
    this.#mask = newMask;
    this.#paddle = newPaddle;
    const fired = held !== Shift.NONE && held !== this.heldShift ? held : Shift.NONE;
    if (fired !== Shift.NONE) this.heldSinceMs = Date.now();
    if (held === Shift.NONE) this.heldSinceMs = 0;
    this.heldShift = held;
    return new ControllerEvent({ shift: fired, mask: newMask, paddle: newPaddle, raw: d });
  }

  #battery(d) {
    const pct = d.length > 2 ? d[2] : 0;
    return pct >= 1 && pct <= 100 ? pct : null;
  }
}

// ── Play protobuf notification parsing ────────────────────────────

function fieldOn(fields, number) {
  const f = fields.find((x) => x.number === number);
  return f ? f.value === 0 : false;
}

const zigzag = (v) => (v >>> 1) ^ -(v & 1);

class Notification {
  constructor(fieldsSeen, rightSide, button2, button3, button4, button5, shoulder, power, steerBrake, extra) {
    this.fieldsSeen = fieldsSeen;
    this.rightSide = rightSide;
    this.button2 = button2;
    this.button3 = button3;
    this.button4 = button4;
    this.button5 = button5;
    this.shoulder = shoulder;
    this.power = power;
    this.steerBrake = steerBrake;
    this.extra = extra;
  }
  hasInput() {
    return this.button2 || this.button3 || this.button4 || this.button5 ||
      this.shoulder || this.power || this.steerBrake !== 0 || this.extra !== 0;
  }
}

function bestNotification(d) {
  let best = null;
  let bestScore = 0;
  const limit = Math.min(d.length, 20);
  for (let off = 1; off < limit; off++) {
    const n = parseNotification(d, off);
    if (n.fieldsSeen === 0) continue;
    let score = n.fieldsSeen;
    if (n.hasInput()) score += 10;
    if (score > bestScore) { bestScore = score; best = n; }
  }
  return best;
}

function parseNotification(d, offset) {
  let fields = 0, right = false;
  let b2 = false, b3 = false, b4 = false, b5 = false;
  let shoulder = false, power = false;
  let steer = 0, extra = 0;
  let p = offset;
  while (p < d.length) {
    const tag = Wire.varint(d, p);
    p = tag.end;
    if (tag.value === 0 || (tag.value & 7) !== 0) break;
    const v = Wire.varint(d, p);
    p = v.end;
    fields++;
    switch (Math.floor(tag.value / 8)) {
      case 1: right = v.value === 0; break;
      case 2: b2 = v.value === 0; break;
      case 3: b3 = v.value === 0; break;
      case 4: b4 = v.value === 0; break;
      case 5: b5 = v.value === 0; break;
      case 6: shoulder = v.value === 0; break;
      case 7: power = v.value === 0; break;
      case 8: steer = zigzag(v.value); break;
      case 9: extra = v.value; break;
    }
  }
  return new Notification(fields, right, b2, b3, b4, b5, shoulder, power, steer, extra);
}

// Analog group: field 1 = which paddle (0 left, 1 right),
// field 2 = zigzag-signed deflection.
function analogGroup(body) {
  let location = -1, value = 0, haveValue = false;
  for (const f of Wire.fields(body)) {
    if (f.wire !== 0) continue;
    if (f.number === 1) location = f.value;
    if (f.number === 2) { value = zigzag(f.value); haveValue = true; }
  }
  return location >= 0 && haveValue ? { loc: location, value } : null;
}
