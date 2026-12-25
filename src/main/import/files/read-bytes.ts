import type { FileHandle } from 'node:fs/promises';

/** `length` bytes of the file from `position`; fewer where it ends before. */
export async function readAt(fh: FileHandle, position: number, length: number): Promise<Buffer> {
  const buf = Buffer.alloc(Math.max(0, length));
  const { bytesRead } = await fh.read(buf, 0, buf.length, Math.max(0, position));
  return buf.subarray(0, bytesRead);
}

/** One box of an MP4's or a QuickTime file's (ISO base media). */
export interface Box {
  type: string;
  /** Where its contents start and end. */
  start: number;
  end: number;
}

/** The boxes in buf[from, to). */
export function boxesIn(buf: Buffer, from: number, to: number): Box[] {
  const out: Box[] = [];
  let at = from;
  while (at + 8 <= to) {
    let size = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    let header = 8;
    if (size === 1) {
      if (at + 16 > to) break;
      size = Number(buf.readBigUInt64BE(at + 8));
      header = 16;
    } else if (size === 0) size = to - at;
    if (size < header || at + size > to) break;
    out.push({ type, start: at + header, end: at + size });
    at += size;
  }
  return out;
}

/** The first box of `type` within `box`. */
export const child = (buf: Buffer, box: Box | undefined, type: string): Box | undefined =>
  box ? boxesIn(buf, box.start, box.end).find((b) => b.type === type) : undefined;
