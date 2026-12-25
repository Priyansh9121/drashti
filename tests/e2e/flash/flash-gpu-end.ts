/**
 * flash-29-gpu-end's judge, apart from the app so a unit can run it on frames made up (src/shared/stream/flash-gpu-end.test.ts).
 *
 * The lead's ruling (O7, 17 Dec, alpha.29): GA29f's Windows runner, with no graphics chip (software GL), froze its
 * renderer for 3-6 s inside a recording: nothing drawn, then black, then the slide from two Takes back, then the slide
 * after. Where chipOf() reads 'no', a recording with more than STALL_MS and no frame is not judged (its frames are said
 * as P_EVIDENCE GPU-END-STALL); every other recording is judged as before, by the same 0.1. A kind on a screen with no
 * judged recording fails. Where the chip reads 'yes' (the Mac, every real computer), nothing changes.
 */

/** A renderer frozen longer than this (ms), with no frame, leaves its recording unjudged where there is no chip. */
export const STALL_MS = 1000;

/**
 * The longest a screen went with no frame (ms): from the recording's start (`since`, s) to its first frame captured
 * since, and between its frames (each capture time, s). Not after its last: a settled screen sends none. Infinity with
 * no frame captured since the start.
 */
export function longestStill(since: number, captured: readonly number[]): number {
  const times = captured.filter((t) => t >= since).sort((a, b) => a - b);
  if (times.length === 0) return Infinity;
  let longest = 0,
    previous = since;
  for (const t of times) {
    longest = Math.max(longest, t - previous);
    previous = t;
  }
  return Math.round(longest * 1000);
}

/** What the judge reads of one recording of one screen. */
export interface GpuEndMeasure {
  high: number;
  start: number;
  end: number;
  stallMs: number;
}

export interface GpuEndVerdict {
  /** Judged recordings with a frame lighter than both slides by more than the limit: the spec's failure. */
  lighter: string[];
  /** Recordings not judged (no chip only): a renderer frozen longer than STALL_MS. */
  stalled: { run: string; surface: string; stallMs: number }[];
  /** A kind on a screen with no judged recording at all: the spec's failure too (never a silent pass). */
  unjudged: string[];
}

/**
 * Each recording judged as flash-29-gpu-end always has (no frame lighter than both its slides by more than `limit`),
 * except, where `chip` is 'no', one with more than STALL_MS and no frame. A run's kind is the one its label names.
 */
export function judgeGpuEnd(
  results: Readonly<Record<string, Readonly<Record<string, GpuEndMeasure>>>>,
  kinds: readonly string[],
  chip: 'yes' | 'no' | 'unknown' | undefined,
  limit = 0.1,
): GpuEndVerdict {
  const verdict: GpuEndVerdict = { lighter: [], stalled: [], unjudged: [] };
  const judged = new Map<string, number>();
  for (const [run, bySurface] of Object.entries(results)) {
    const kind = kinds.find((k) => run.includes(` ${k},`)) ?? run;
    for (const [surface, m] of Object.entries(bySurface)) {
      const key = `${kind} on the ${surface}`;
      judged.set(key, judged.get(key) ?? 0);
      if (chip === 'no' && m.stallMs > STALL_MS) {
        verdict.stalled.push({ run, surface, stallMs: m.stallMs });
        continue;
      }
      judged.set(key, (judged.get(key) ?? 0) + 1);
      if (m.high > Math.max(m.start, m.end) + limit)
        verdict.lighter.push(
          `${run} on the ${surface}: a frame of ${String(m.high)}, from ${String(m.start)} to ${String(m.end)}`,
        );
    }
  }
  for (const [key, n] of judged)
    if (n === 0)
      verdict.unjudged.push(`${key}: no recording judged, every one frozen over ${String(STALL_MS)} ms`);
  return verdict;
}
