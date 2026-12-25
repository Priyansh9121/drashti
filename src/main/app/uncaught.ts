/*
 * The main process's errors that nothing caught, each said once (alpha.31). One that comes again and again (a timer's,
 * or one that saying it makes) would hold up the process that carries every slide change, as the crash journal waits for
 * the disk, and push all else out of the journal. So the same error within a minute is only counted; the next one said
 * after that names how many there were.
 */

/** How long an error said is only counted when it comes again. */
export const SAME_ERROR_MS = 60_000;
/** How Main's log begins the line of a fault beside a press, which the show went on from: the window tests look for it. */
export const SHOW_FAULT = 'The show went on past a fault';
/** The errors kept apart at most: past it, all begin anew. */
const KEPT = 50;

/** An error's kind and the place it comes from: its words may differ each time (a number, a file's name). */
export function placeOf(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const from = error.stack?.split('\n').find((line) => line.trimStart().startsWith('at '));
  return from ? `${error.name} ${from.trim()}` : String(error);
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
