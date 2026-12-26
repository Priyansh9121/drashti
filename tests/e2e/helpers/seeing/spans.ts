/** A run of frames alike in a fault: from its first frame's time to the next good frame's (or the recording's end). */
export interface Span {
  from: number;
  to: number;
  ms: number;
  frames: number;
}

/** Runs of frames with `bad`, each to the next frame without it (or `until`). */
export function spansOf<T extends { t: number }>(
  frames: readonly T[],
  bad: (f: T) => boolean,
  until: number,
): Span[] {
  const out: Span[] = [];
  let from = NaN;
  let count = 0;
  const close = (to: number) => {
    if (count > 0) out.push({ from, to, ms: Math.round(to - from), frames: count });
    count = 0;
  };
  for (const f of frames) {
    if (!bad(f)) close(f.t);
    else if (count++ === 0) from = f.t;
  }
  close(until);
  return out;
}
