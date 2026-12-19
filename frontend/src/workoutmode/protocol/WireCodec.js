/**
 * Just enough protobuf to handle Zwift's controller frames — varint
 * decoding and field iteration (port of GearLink Wire.kt).
 */

/**
 * Reads a varint at [pos]; returns {value, end} where value is a
 * Number (safe up to 2^53) and end is the offset after it.
 */
export function varint(data, pos) {
  let result = 0;
  let shift = 0;
  let p = pos;
  while (p < data.length) {
    const b = data[p];
    result += (b & 0x7f) * 2 ** shift;
    p++;
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  return { value: result, end: p };
}

/**
 * Walk a buffer and split it into typed fields.
 * Wire types: 0 varint, 1 fixed64, 2 length-delimited, 5 fixed32.
 * @returns {Array<{number:number, wire:number, value:number, bytes:Uint8Array|null}>}
 */
export function fields(data) {
  const out = [];
  let p = 0;
  while (p < data.length) {
    const tag = varint(data, p);
    p = tag.end;
    const num = Math.floor(tag.value / 8);
    const wire = tag.value & 0x7;
    if (wire === 0) {
      const v = varint(data, p);
      p = v.end;
      out.push({ number: num, wire, value: v.value, bytes: null });
    } else if (wire === 1) {
      let v = 0;
      for (let i = 0; i < 8; i++) v += ((data[p + i] || 0) & 0xff) * 2 ** (i * 8);
      p += 8;
      out.push({ number: num, wire, value: v, bytes: null });
    } else if (wire === 2) {
      const len = varint(data, p);
      p = len.end;
      const end = Math.min(data.length, p + len.value);
      out.push({ number: num, wire, value: len.value, bytes: data.slice(p, end) });
      p = end;
    } else if (wire === 5) {
      let v = 0;
      for (let i = 0; i < 4; i++) v += ((data[p + i] || 0) & 0xff) * 2 ** (i * 8);
      p += 4;
      out.push({ number: num, wire, value: v, bytes: null });
    } else {
      break;
    }
  }
  return out;
}
