import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

/** A camera's file has some twenty boxes on the way to its matrices: past this many it is not looked through further. */
const BOXES_MOST = 1000;

interface Box {
  start: number;
  end: number;
}
/** An open MP4, and how many of its boxes have been looked at. */
interface Looked {
  fd: number;
  boxes: number;
}
/** The boxes of this type in [start, end), by their headers alone (`first`: up to the first one). */
function boxes(looked: Looked, type: string, { start, end }: Box, first = false): Box[] {
  const found: Box[] = [];
  const head = Buffer.alloc(16);
  let at = start;
  while (at + 8 <= end && !(first && found.length > 0)) {
    if (++looked.boxes > BOXES_MOST) throw new Error('Too many boxes');
    readSync(looked.fd, head, 0, 16, at);
    // A length of 1: the real one follows, in 8 bytes; 0: to the end.
    const short = head.readUInt32BE(0);
    const long = short === 1;
    const length = long ? Number(head.readBigUInt64BE(8)) : short === 0 ? end - at : short;
    if (length < (long ? 16 : 8) || at + length > end) break;
    if (head.toString('latin1', 4, 8) === type) found.push({ start: at + (long ? 16 : 8), end: at + length });
    at += length;
  }
  return found;
}

/**
 * Whether this MP4 has its picture shown mirrored, as some phones' front cameras and camera apps write it. FFmpeg's words
 * give only an angle, the same as for a plain turn, so the file's own matrices are looked at (secread5, 24 Dec 2026). True
 * too when they cannot be told: such a video is made anew, never copied.
 */
export function shownMirrored(file: string): boolean {
  let fd: number | null = null;
  try {
    fd = openSync(file, 'r');
    const open = { fd, boxes: 0 };
    const heads = boxes(open, 'moov', { start: 0, end: fstatSync(fd).size }, true)
      .flatMap((movie) => boxes(open, 'trak', movie))
      .flatMap((track) => boxes(open, 'tkhd', track, true));
    if (heads.length === 0) return true;
    return heads.some(({ start, end }) => {
      const box = Buffer.alloc(88);
      // Version and flags, the times (longer in version 1), then layer, group and volume; the matrix: a b u c d v x y w.
      if (readSync(open.fd, box, 0, box.length, start) < 80 || end - start < 84) return true;
      const at = 4 + (box[0] === 1 ? 32 : 20) + 16;
      const [a = 0, b = 0, c = 0, d = 0] = [0, 4, 12, 16].map((n) => box.readInt32BE(at + n));
      return a * d - b * c < 0;
    });
  } catch {
    return true;
  } finally {
    if (fd !== null) closeSync(fd);
  }
}
