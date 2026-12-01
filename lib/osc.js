// Minimal OSC 1.0 encoder / decoder (no dependencies)
'use strict';

function pad4(n) { return (4 - (n % 4)) % 4; }

function encString(str) {
  const b = Buffer.from(String(str), 'utf8');
  const out = Buffer.alloc(b.length + 1 + pad4(b.length + 1));
  b.copy(out);
  return out;
}

function encInt(v) { const b = Buffer.alloc(4); b.writeInt32BE((v | 0), 0); return b; }
function encFloat(v) { const b = Buffer.alloc(4); b.writeFloatBE(Number(v) || 0, 0); return b; }

// Normalise an argument into {type, value}
function normArg(a) {
  if (a && typeof a === 'object' && 'type' in a) return a;
  if (typeof a === 'boolean') return { type: a ? 'T' : 'F', value: a };
  if (typeof a === 'number') return Number.isInteger(a) ? { type: 'i', value: a } : { type: 'f', value: a };
  if (a === null || a === undefined) return { type: 'N', value: null };
  return { type: 's', value: String(a) };
}

function encodeMessage(address, args = []) {
  if (typeof address !== 'string' || address[0] !== '/') throw new Error('OSC address must start with "/"');
  const parts = [encString(address)];
  let tags = ',';
  const data = [];
  for (const raw of args) {
    const a = normArg(raw);
    switch (a.type) {
      case 'i': tags += 'i'; data.push(encInt(a.value)); break;
      case 'f': tags += 'f'; data.push(encFloat(a.value)); break;
      case 's': tags += 's'; data.push(encString(a.value)); break;
      case 'T': tags += 'T'; break;
      case 'F': tags += 'F'; break;
      case 'N': tags += 'N'; break;
      default: tags += 's'; data.push(encString(a.value));
    }
  }
  parts.push(encString(tags), ...data);
  return Buffer.concat(parts);
}

function readString(buf, off) {
  let end = off;
  while (end < buf.length && buf[end] !== 0) end++;
  const s = buf.toString('utf8', off, end);
  // strings are null-terminated and padded to a multiple of 4 (off is always 4-aligned)
  const len = end - off + 1;
  return [s, off + len + pad4(len)];
}

function decode(buf) {
  const msgs = [];
  (function walk(b) {
    if (b.length >= 8 && b.toString('utf8', 0, 7) === '#bundle') {
      let off = 16;
      while (off + 4 <= b.length) {
        const size = b.readInt32BE(off); off += 4;
        walk(b.subarray(off, off + size)); off += size;
      }
      return;
    }
    let [address, off] = readString(b, 0);
    let tags = ',';
    if (off < b.length) [tags, off] = readString(b, off);
    const args = [];
    for (const t of tags.slice(1)) {
      if (t === 'i') { args.push(b.readInt32BE(off)); off += 4; }
      else if (t === 'f') { args.push(b.readFloatBE(off)); off += 4; }
      else if (t === 's') { let s; [s, off] = readString(b, off); args.push(s); }
      else if (t === 'T') args.push(true);
      else if (t === 'F') args.push(false);
      else if (t === 'N') args.push(null);
      else if (t === 'd') { args.push(b.readDoubleBE(off)); off += 8; }
      else if (t === 'h') { args.push(Number(b.readBigInt64BE(off))); off += 8; }
    }
    msgs.push({ address, args });
  })(buf);
  return msgs;
}

module.exports = { encodeMessage, decode, normArg };
