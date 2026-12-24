/*
 * What an FFmpeg command has really written, packet by packet, as plain numbers on its standard output (alpha.31):
 * whether a piece of a combine is whole, and whether the joined video has every picture at its moment, is known from
 * these, never from FFmpeg's exit code (it is 0 for a joined file whose second half is broken) nor its progress lines.
 */

/** A copy's packets as FFmpeg lists them beside the file it writes: put after that output, with its `-map` and `-t`. */
export const LISTED = ['-f', 'framecrc', 'pipe:1'];
/** The same for what FFmpeg encodes (which it cannot copy and list at once): each packet's moment, before its output. */
export const LISTED_ENCODES = ['-stats_mux_pre', 'pipe:1', '-stats_mux_pre_fmt', '{t}'];

export interface Packet {
  /** Seconds from the file's start. */
  pts: number;
  dts: number;
  key: boolean;
}

/** Each stream's packets as listed, in the order they are decoded: up to four streams. */
export type Listed = [Packet[], Packet[], Packet[], Packet[]];

/** Reads those lists as they come. */
export class Written {
  readonly streams: Listed = [[], [], [], []];
  /** The H.264 headers among the packets (extract_extradata names each): more than one when a video changes half way. */
  readonly headers = new Set<string>();
  private readonly units = [1, 1, 1, 1];
  private rest = '';

  push(chunk: Buffer | string): void {
    const lines = (this.rest + chunk.toString()).split('\n');
    this.rest = lines.pop() ?? '';
    for (const line of lines) this.line(line);
  }

  private line(line: string): void {
    const moment = /^(-?\d+(?:\.\d+)?(?:e[-+]\d+)?)\s*$/u.exec(line);
    if (moment) {
      const at = Number(moment[1]);
      this.streams[0].push({ pts: at, dts: at, key: false });
      return;
    }
    const clock = /^#tb ([0-3]): (\d+)\/(\d+)/u.exec(line);
    if (clock) this.units[Number(clock[1])] = Number(clock[2]) / Number(clock[3]);
    // "stream, dts, pts, duration, size, checksum[, F=flags]": the flags are written when not a plain keyframe's (1).
    const packet =
      /^([0-3]),\s*(-?\d+),\s*(-?\d+),\s*-?\d+,\s*\d+,\s*0x[0-9a-f]+(?:, F=0x([0-9A-F]+))?/u.exec(line);
    if (!packet) return;
    const header = /New Extradata,\s*(\d+, 0x[0-9a-f]+)/u.exec(line)?.[1];
    if (header !== undefined) this.headers.add(header);
    const stream = Number(packet[1]) as 0 | 1 | 2 | 3;
    const unit = this.units[stream] ?? 1;
    this.streams[stream].push({
      pts: Number(packet[3]) * unit,
      dts: Number(packet[2]) * unit,
      key: packet[4] === undefined || Number.parseInt(packet[4], 16) === 1,
    });
  }
}
