/*
 * The main process's errors that nothing caught, each said once (alpha.31): one that comes again and again (a timer's,
 * or one that saying it makes: 23 Dec 2026, 10 MB of log a minute) was written to the log and, waiting for the disk, to
 * the crash journal every time, on the process that carries every slide change, and pushed all else out of the journal.
 * The same error within a minute is only counted; the next one said after that names how many there were.
 */

/** How long an error said is only counted when it comes again. */
export const SAME_ERROR_MS = 60_000;
/** The errors kept apart at most: past it, all begin anew. */
const KEPT = 50;

/** An error's kind and the place it comes from: its words may differ each time (a number, a file's name). */
function placeOf(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const from = error.stack?.split('\n').find((line) => line.trimStart().startsWith('at '));
  return `${error.name} ${from?.trim() ?? error.message}`;
}

export class UncaughtErrors {
  private readonly seen = new Map<string, { said: number; more: number }>();

  constructor(
    /** `more`: how many times it came, uncounted until now, since it was last said. */
    private readonly say: (error: unknown, more: number) => void,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Never fails itself: an error out of the handler for them would end Drashti in the middle of the show. */
  came(error: unknown): void {
    try {
      this.take(error);
    } catch {
      // It cannot be put into words.
    }
  }

  private take(error: unknown): void {
    const place = placeOf(error);
    const before = this.seen.get(place);
    const now = this.now();
    if (before && now - before.said < SAME_ERROR_MS) {
      before.more++;
      return;
    }
    if (this.seen.size >= KEPT) this.seen.clear();
    this.seen.set(place, { said: now, more: 0 });
    this.say(error, before?.more ?? 0);
  }
}
