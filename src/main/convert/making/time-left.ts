/*
 * How long a save still takes, from its first second (Combine videos…, alpha.31): the work left at the pace seen so far,
 * begun with the pace of the save before it (or what a usual computer manages) so the first answer is already near, and
 * weighed less the longer this one has gone. Work is counted as pieces.ts counts it, in any unit.
 */

/** For how long the pace known before counts as much as the one seen (ms). */
const KNOWN_FOR_MS = 4000;

export class TimeLeft {
  private from: { at: number; done: number } | null = null;
  constructor(
    /** The work a second is expected to do; kept for the next save as this one goes. */
    private pace: number,
    private readonly now: () => number = () => performance.now(),
  ) {}
  /** It starts, or goes on after a wait, with this much done already. */
  begin(done: number): void {
    this.from = { at: this.now(), done };
  }
  /** How long the rest takes (ms), `done` of `total` done. */
  left(done: number, total: number): number | null {
    if (!this.from) return null;
    const passed = this.now() - this.from.at;
    const seen = Math.max(0, done - this.from.done);
    const pace = (seen + (this.pace * KNOWN_FOR_MS) / 1000) / (passed + KNOWN_FOR_MS);
    return Math.max(0, total - done) / pace;
  }
  /** It is done: the next one expects this pace. */
  end(done: number): void {
    if (!this.from) return;
    const passed = this.now() - this.from.at;
    const seen = done - this.from.done;
    if (seen > 0 && passed > 0) this.pace = (seen / passed) * 1000;
    this.from = null;
  }
}
