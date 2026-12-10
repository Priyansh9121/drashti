import {
  iwaBytes,
  IwaError,
  MAX_IWA_BYTES,
  MAX_IWA_OBJECTS,
  type Proto,
  protoNumber,
  readProto,
} from './iwa';

/*
 * Apple's .iwa parts written again (alpha.28, #8): copies of a Keynote file with a few of its objects changed, so that
 * macOS's Quick Look draws its slides as each of their builds leaves them (./key-builds.ts). A part's objects stay as
 * they were, byte for byte, but for the messages changed; the whole is framed again as Snappy blocks of literals
 * (valid Snappy that is just not smaller), in chunks of at most 64 KiB as Keynote writes them.
 */

function varint(n: number): Buffer {
  const out: number[] = [];
  let v = n;
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) b |= 0x80;
    out.push(b);
  } while (v > 0);
  return Buffer.from(out);
}

function readVarint(src: Uint8Array, at: number): [number, number] {
  let result = 0;
  let scale = 1;
  for (let i = at; i < src.length && i < at + 10; i++) {
    const b = src[i] ?? 0;
    result += (b & 0x7f) * scale;
    if ((b & 0x80) === 0) return [result, i + 1];
    scale *= 128;
  }
  throw new IwaError('A length in an .iwa part is cut short.');
}

/** A message's fields as bytes again, field by field in the order they were first read. */
export function writeProto(m: Proto): Buffer {
  const parts: Buffer[] = [];
  for (const [n, values] of m) {
    for (const v of values) {
      if (v.wire === 0) parts.push(varint(n * 8), varint(v.n));
      else if (v.wire === 2) parts.push(varint(n * 8 + 2), varint(v.bytes.length), v.bytes);
      else parts.push(varint(n * 8 + v.wire), v.bytes);
    }
  }
  return Buffer.concat(parts);
}

/** Bytes as one Snappy block of literals: their length, then runs of at most 64 KiB each. */
function snappyLiterals(data: Buffer): Buffer {
  const parts: Buffer[] = [varint(data.length)];
  for (let at = 0; at < data.length; at += 0x10000) {
    const piece = data.subarray(at, Math.min(data.length, at + 0x10000));
    const n = piece.length - 1;
    if (n < 60) parts.push(Buffer.from([n << 2]));
    else if (n < 0x100) parts.push(Buffer.from([60 << 2, n]));
    else parts.push(Buffer.from([61 << 2, n & 0xff, n >> 8]));
    parts.push(piece);
  }
  return Buffer.concat(parts);
}

/** A part's bytes in Apple's framing: chunks of at most 64 KiB, each a 0 byte, a 3-byte length and a Snappy block. */
export function iwaFrame(bytes: Buffer): Buffer {
  const chunks: Buffer[] = [];
  let at = 0;
  do {
    const block = snappyLiterals(bytes.subarray(at, Math.min(bytes.length, at + 0x10000)));
    chunks.push(Buffer.from([0, block.length & 0xff, (block.length >> 8) & 0xff, block.length >> 16]), block);
    at += 0x10000;
  } while (at < bytes.length);
  return Buffer.concat(chunks);
}

/**
 * The part with some of its objects' messages changed: `edit` is given each object's identifier and its first message
 * (the object's own), and returns the new message, or undefined to keep it. Null when nothing changed.
 */
export function editIwa(
  part: Uint8Array,
  edit: (id: number, message: Proto) => Proto | undefined,
  max = MAX_IWA_BYTES,
): Buffer | null {
  const bytes = iwaBytes(part, max);
  const out: Buffer[] = [];
  let changed = false;
  let objects = 0;
  let i = 0;
  while (i < bytes.length) {
    if (++objects > MAX_IWA_OBJECTS) throw new IwaError('An .iwa part has too many objects.');
    const start = i;
    const [length, after] = readVarint(bytes, i);
    if (after + length > bytes.length) throw new IwaError('An object’s header runs past its part.');
    const info = readProto(bytes.subarray(after, after + length));
    i = after + length;
    const infos = info.get(2) ?? [];
    const lengths = infos.map((v) => (v.wire === 2 ? (protoNumber(readProto(v.bytes), 3) ?? 0) : 0));
    const total = lengths.reduce((sum, n) => sum + n, 0);
    if (i + total > bytes.length) throw new IwaError('An object’s message runs past its part.');
    const body = bytes.subarray(i, i + total);
    i += total;
    const id = protoNumber(info, 1);
    const first = infos[0];
    const firstLength = lengths[0] ?? 0;
    const next =
      id !== undefined && first?.wire === 2 ? edit(id, readProto(body.subarray(0, firstLength))) : undefined;
    if (!next || first?.wire !== 2) {
      out.push(bytes.subarray(start, i));
      continue;
    }
    const message = writeProto(next);
    const messageInfo = readProto(first.bytes);
    messageInfo.set(3, [{ wire: 0, n: message.length }]);
    info.set(2, [{ wire: 2, bytes: writeProto(messageInfo) }, ...infos.slice(1)]);
    const header = writeProto(info);
    out.push(varint(header.length), header, message, body.subarray(firstLength));
    changed = true;
  }
  return changed ? iwaFrame(Buffer.concat(out)) : null;
}
