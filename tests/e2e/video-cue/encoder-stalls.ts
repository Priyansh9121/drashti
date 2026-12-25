/*
 * The stream encoder's stalls in S5's fades (alpha.28, a-s5cue; held for the owner's yes, as it changes what a round
 * counts). On a starved CI Windows runner the stream's x264 encoder gave nothing for 5.3 s, ending just as a fade began,
 * and the recording lost that fade while the page's sampler heard both its sounds (run 48356645230, try 1: "the
 * recording shows 2 crossfades of sounds 0+1, for 3 fades asked"). A round counts only if no stall of the encoder of
 * STALL_REDO_MS or more overlaps its fade; otherwise video-cue-cost does it again, at most twice.
 *
 * The stalls are Drashti's own word: the Stall watch (src/main/stream/worker/stall-watch.ts encoderStall) says "the
 * encoder gave no cluster for Nms" at its one-second tick once the encoder has given nothing for its QUIET_MS (5 s),
 * and again while it lasts. Each line is a stretch the encoder certainly gave nothing: from N ms before the line to the
 * line. A stall shorter than the watch's quiet is never said, so it is never seen here, and such a round counts as
 * before. Pure functions on the log's lines (unit tests: tests/rules/e2e-tools/e2e-encoder-stalls.test.ts).
 */

/** The Stall watch's quiet before it says an encoder stall (stall-watch.ts QUIET_MS; the unit test holds them equal). */
export const ENCODER_QUIET_MS = 5000;
/** After a fade's end, by when a stall that began in it is in the log: the watch's quiet, its tick, the log's write. */
export const ENCODER_STALL_SAID_WITHIN_MS = ENCODER_QUIET_MS + 2000;
/** A stall this long or longer that overlaps a round's fade: the round does not count, and is done again. */
export const STALL_REDO_MS = 2000;

/** A stretch the stream's encoder gave nothing (ms since the epoch, as Drashti's engine and log keep time). */
export interface EncoderStall {
  from: number;
  to: number;
  ms: number;
}

/** A log line's ISO time (src/main/logs/log.ts: UTC), its level, then the Stall watch's encoder line, held back or not. */
const STALL_LINE =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) \[[a-z]+\] .*?\bStall watch(?: \(\d+ held back before this\))?: the encoder gave no cluster for (\d+)ms\b/u;

/** Every encoder stall the Stall watch said in these log lines, in their order. */
export function encoderStalls(lines: readonly string[]): EncoderStall[] {
  return lines.flatMap((line) => {
    const found = STALL_LINE.exec(line);
    if (!found) return [];
    const to = Date.parse(found[1] ?? '');
    const ms = Number(found[2]);
    return Number.isFinite(to) && Number.isFinite(ms) ? [{ from: to - ms, to, ms }] : [];
  });
}

/** The first stall of `longest` ms or more that overlaps the fade, or null: a round with none counts. */
export function stallInFade(
  stalls: readonly EncoderStall[],
  fade: { at: number; durationMs: number },
  longest = STALL_REDO_MS,
): EncoderStall | null {
  return stalls.find((s) => s.ms >= longest && s.from < fade.at + fade.durationMs && s.to > fade.at) ?? null;
}

/** A stall in words, against its fade, for the redo's line and the failure that ends the redos. */
export function stallWords(stall: EncoderStall, fade: { at: number }): string {
  const place = (ms: number) =>
    ms < 0
      ? `${(-ms / 1000).toFixed(1)} s before the fade began`
      : ms === 0
        ? 'as the fade began'
        : `${(ms / 1000).toFixed(1)} s into it`;
  return `the stream’s encoder gave no output for ${String(Math.round(stall.ms))} ms, from ${place(stall.from - fade.at)} to ${place(stall.to - fade.at)}`;
}
