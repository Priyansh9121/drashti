/*
 * Apple's iWork archives (alpha.28, #8: a Keynote file read by Drashti itself, Keynote never opened). A .key is a zip
 * whose `Index/*.iwa` parts hold the document as objects. Each .iwa is Snappy-compressed in Apple's own framing (no
 * stream identifier, no checksums: a 0 byte, a 3-byte little-endian length, then one raw Snappy block), and the
 * uncompressed bytes are objects one after another: a varint length, a TSP.ArchiveInfo naming the object's identifier
 * and its messages' types and lengths, then those messages (protocol buffers). The message layouts come from the
 * descriptors Keynote's own binaries carry (KNArchives.proto, TSPArchiveMessages.proto, TSDArchives.proto ...), read
 * once from Keynote 14.5 on the dev Mac (assister/s59-notes/reports/import28/HANDOVER-key.md). Nothing here is
 * trusted: every length is checked against what is left and against the limits below, and a broken part throws.
 *
 * The Snappy and protocol buffer readers are Drashti's own, small and only what these parts need (no new library).
 */

/** At most this much uncompressed from one .iwa part. */
export const MAX_IWA_BYTES = 64 * 1024 * 1024;
/** At most this many objects in one part. */
export const MAX_IWA_OBJECTS = 200_000;

export class IwaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IwaError';
  }
}

// ---- Snappy ------------------------------------------------------------------------------------

/** A varint (at most 5 bytes: 32 bits) at `at`, and where it ends. */
function varint32(src: Uint8Array, at: number): [number, number] {
  let value = 0;
  for (let shift = 0, i = at; shift < 35; shift += 7, i++) {
    if (i >= src.length) throw new IwaError('A Snappy block ends inside a length.');
    const b = src[i] ?? 0;
    value += (b & 0x7f) * 2 ** shift;
    if ((b & 0x80) === 0) return [value, i + 1];
  }
  throw new IwaError('A Snappy length is too long.');
}

/**
 * One raw Snappy block (Google's format: its uncompressed length, then literals and back-copies), at most `max` bytes
 * uncompressed.
 */
export function snappyBlock(src: Uint8Array, max = MAX_IWA_BYTES): Buffer {
  const [length, start] = varint32(src, 0);
  if (length > max) throw new IwaError('A Snappy block is too large.');
  const out = Buffer.alloc(length);
  let o = 0;
  let i = start;
  while (i < src.length) {
    const tag = src[i++] ?? 0;
    const kind = tag & 3;
    if (kind === 0) {
      let len = (tag >> 2) + 1;
      if (len > 60) {
        const extra = len - 60;
        if (i + extra > src.length) throw new IwaError('A Snappy literal ends early.');
        len = 0;
        for (let k = 0; k < extra; k++) len += (src[i + k] ?? 0) * 2 ** (8 * k);
        len += 1;
        i += extra;
      }
      if (i + len > src.length || o + len > length)
        throw new IwaError('A Snappy literal runs past its block.');
      out.set(src.subarray(i, i + len), o);
      i += len;
      o += len;
      continue;
    }
    let len: number;
    let offset: number;
    if (kind === 1) {
      if (i >= src.length) throw new IwaError('A Snappy copy ends early.');
      len = ((tag >> 2) & 7) + 4;
      offset = ((tag >> 5) << 8) | (src[i++] ?? 0);
    } else if (kind === 2) {
      if (i + 2 > src.length) throw new IwaError('A Snappy copy ends early.');
      len = (tag >> 2) + 1;
      offset = (src[i] ?? 0) | ((src[i + 1] ?? 0) << 8);
      i += 2;
    } else {
      if (i + 4 > src.length) throw new IwaError('A Snappy copy ends early.');
      len = (tag >> 2) + 1;
      offset =
        ((src[i] ?? 0) | ((src[i + 1] ?? 0) << 8) | ((src[i + 2] ?? 0) << 16)) + (src[i + 3] ?? 0) * 2 ** 24;
      i += 4;
    }
    if (offset === 0 || offset > o || o + len > length)
      throw new IwaError('A Snappy copy reaches outside its block.');
    // Byte by byte: a copy may overlap what it writes (a run).
    for (let k = 0; k < len; k++, o++) out[o] = out[o - offset] ?? 0;
  }
  if (o !== length) throw new IwaError('A Snappy block is shorter than it says.');
  return out;
}

/** An .iwa part uncompressed: its chunks one after another, at most `max` bytes in all. */
export function iwaBytes(part: Uint8Array, max = MAX_IWA_BYTES): Buffer {
  const blocks: Buffer[] = [];
  let total = 0;
  let i = 0;
  while (i < part.length) {
    if (i + 4 > part.length || part[i] !== 0)
      throw new IwaError('An .iwa part has a chunk of an unknown kind.');
    const len = (part[i + 1] ?? 0) | ((part[i + 2] ?? 0) << 8) | ((part[i + 3] ?? 0) << 16);
    i += 4;
    if (i + len > part.length) throw new IwaError('An .iwa chunk runs past its part.');
    const block = snappyBlock(part.subarray(i, i + len), max - total);
    total += block.length;
    blocks.push(block);
    i += len;
  }
  return Buffer.concat(blocks, total);
}

// ---- protocol buffers --------------------------------------------------------------------------

/** One field of a message as it is in the bytes: a varint's value, 8 or 4 fixed bytes, or a length's bytes. */
export type ProtoValue = { wire: 0; n: number } | { wire: 1 | 5 | 2; bytes: Buffer };

/** A message's fields by number, each in the order written (a repeated field, or one written twice). */
export type Proto = Map<number, ProtoValue[]>;

/** A varint up to 64 bits as a number (exact to 2^53, which every identifier and count here is under). */
function varint(src: Uint8Array, at: number): [number, number] {
  let value = 0;
  for (let shift = 0, i = at; shift < 70; shift += 7, i++) {
    if (i >= src.length) throw new IwaError('A message ends inside a number.');
    const b = src[i] ?? 0;
    value += (b & 0x7f) * 2 ** shift;
    if ((b & 0x80) === 0) return [value, i + 1];
  }
  throw new IwaError('A message has a number that is too long.');
}

/** A message's fields. Throws on a field that runs past the message or a kind of field no message here uses. */
export function readProto(src: Buffer): Proto {
  const out: Proto = new Map();
  let i = 0;
  while (i < src.length) {
    const [key, next] = varint(src, i);
    i = next;
    const num = Math.floor(key / 8);
    const wire = key % 8;
    if (num === 0) throw new IwaError('A message has a field numbered 0.');
    let value: ProtoValue;
    if (wire === 0) {
      const [n, after] = varint(src, i);
      value = { wire: 0, n };
      i = after;
    } else if (wire === 1 || wire === 5) {
      const len = wire === 1 ? 8 : 4;
      if (i + len > src.length) throw new IwaError('A message ends inside a field.');
      value = { wire, bytes: src.subarray(i, i + len) };
      i += len;
    } else if (wire === 2) {
      const [len, after] = varint(src, i);
      if (after + len > src.length) throw new IwaError('A message field runs past its message.');
      value = { wire: 2, bytes: src.subarray(after, after + len) };
      i = after + len;
    } else throw new IwaError('A message has a field of an unknown kind.');
    const list = out.get(num);
    if (list) list.push(value);
    else out.set(num, [value]);
  }
  return out;
}

const last = (m: Proto, n: number) => {
  const list = m.get(n);
  return list ? list[list.length - 1] : undefined;
};

/** A varint field (uint32/uint64/enum/int32 as written; a bool is 0 or 1), or undefined. */
export function protoNumber(m: Proto, n: number): number | undefined {
  const v = last(m, n);
  return v?.wire === 0 ? v.n : undefined;
}

export function protoBool(m: Proto, n: number): boolean | undefined {
  const v = protoNumber(m, n);
  return v === undefined ? undefined : v !== 0;
}

/** A double (wire 1) or a float (wire 5) field, or undefined. */
export function protoReal(m: Proto, n: number): number | undefined {
  const v = last(m, n);
  if (v?.wire === 1) return v.bytes.readDoubleLE(0);
  if (v?.wire === 5) return v.bytes.readFloatLE(0);
  return undefined;
}

export function protoString(m: Proto, n: number): string | undefined {
  const v = last(m, n);
  return v?.wire === 2 ? v.bytes.toString('utf8') : undefined;
}

/** Every string of a repeated string field. */
export function protoStrings(m: Proto, n: number): string[] {
  return (m.get(n) ?? []).flatMap((v) => (v.wire === 2 ? [v.bytes.toString('utf8')] : []));
}

/** A message field, its parts written more than once merged as protocol buffers merge them; undefined when absent. */
export function protoMessage(m: Proto, n: number): Proto | undefined {
  const list = (m.get(n) ?? []).filter((v): v is { wire: 2; bytes: Buffer } => v.wire === 2);
  if (list.length === 0) return undefined;
  return readProto(Buffer.concat(list.map((v) => v.bytes)));
}

/** Each message of a repeated message field. */
export function protoMessages(m: Proto, n: number): Proto[] {
  return (m.get(n) ?? []).flatMap((v) => (v.wire === 2 ? [readProto(v.bytes)] : []));
}

/** A TSP.Reference's or TSP.DataReference's identifier (its field 1), or undefined. */
export function protoRef(m: Proto, n: number): number | undefined {
  const ref = protoMessage(m, n);
  return ref ? protoNumber(ref, 1) : undefined;
}

/** Each identifier of a repeated reference field. */
export function protoRefs(m: Proto, n: number): number[] {
  return protoMessages(m, n).flatMap((r) => {
    const id = protoNumber(r, 1);
    return id === undefined ? [] : [id];
  });
}

// ---- objects -----------------------------------------------------------------------------------

/** One object of the document: its identifier, its message's type (Apple's registry number) and its message. */
export interface IwaObject {
  id: number;
  type: number;
  message: Buffer;
}

/**
 * The objects of an uncompressed .iwa part. An object's first message is its own; any later ones of the same type are
 * merged into it, as protocol buffers merge (later versions of an object add to it).
 */
export function iwaObjects(bytes: Buffer): IwaObject[] {
  const out: IwaObject[] = [];
  let i = 0;
  while (i < bytes.length) {
    if (out.length >= MAX_IWA_OBJECTS) throw new IwaError('An .iwa part has too many objects.');
    const [len, after] = varint(bytes, i);
    if (after + len > bytes.length) throw new IwaError('An object’s header runs past its part.');
    const info = readProto(bytes.subarray(after, after + len));
    i = after + len;
    const id = protoNumber(info, 1);
    const messages = protoMessages(info, 2);
    let type: number | undefined;
    const parts: Buffer[] = [];
    for (const m of messages) {
      const length = protoNumber(m, 3) ?? 0;
      if (i + length > bytes.length) throw new IwaError('An object’s message runs past its part.');
      const t = protoNumber(m, 1);
      const body = bytes.subarray(i, i + length);
      i += length;
      type ??= t;
      if (t === type) parts.push(body);
    }
    if (id === undefined || type === undefined) continue;
    out.push({
      id,
      type,
      message: parts.length === 1 ? (parts[0] ?? Buffer.alloc(0)) : Buffer.concat(parts),
    });
  }
  return out;
}
