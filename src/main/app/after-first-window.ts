/*
 * Work the operator window does not need in order to open (alpha.31): done once it has drawn its controls, not before.
 * An older computer has two slow cores: whatever else ran while the window loaded (the display copies' hidden window,
 * the program that reads the displays' own identities) was time the operator waited.
 */
export class AfterFirstWindow {
  private waiting: (() => void)[] | null = [];
  private begun = false;
  private readonly latest: NodeJS.Timeout;

  /** `mostMs`: the work is done by then whatever the window does (a page that never loads holds nothing up). */
  constructor(mostMs: number) {
    this.latest = setTimeout(() => {
      this.begin();
    }, mostMs);
  }

  /** Resolves once the work may be done: at once, from then on. */
  wait(): Promise<void> {
    const waiting = this.waiting;
    return waiting ? new Promise((resolve) => waiting.push(resolve)) : Promise.resolve();
  }

  /** The window has drawn its controls. One piece of work each turn: a press is never behind them all. */
  begin(): void {
    if (this.begun) return;
    this.begun = true;
    clearTimeout(this.latest);
    const next = () => {
      const start = this.waiting?.shift();
      if (start) {
        start();
        setImmediate(next);
      } else this.waiting = null;
    };
    next();
  }

  /** Drashti quits: what still waits is never done. */
  drop(): void {
    this.begun = true;
    clearTimeout(this.latest);
    this.waiting = [];
  }
}
