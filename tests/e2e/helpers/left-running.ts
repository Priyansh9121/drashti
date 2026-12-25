/*
 * Drashtis a test left running (leak8, rc1's full native #1, run 48043492249): a Drashti stays running until it is
 * closed or its Playwright worker ends, and a CI worker runs hundreds of tests. On CI's Mac a worker that had run
 * 2500-2900 s had two Drashtis running before its next test started one (host lines: electron 2, helpers 14), 1.4-2.0
 * GB free of 7: automatic-error-reports.spec.ts and media-information.spec.ts never closed the one each of their tests
 * started. launchApp (helpers.ts) asks closeAll() as each start begins: any Drashti started by a test that has ended
 * (tests in a worker run one after another, and none shares a Drashti with another) is closed, and that test named in
 * one LEFT_RUNNING line, so the spec can be put right. One that will not close in time, or whose close fails (a crash
 * as it quits), is stopped dead and said: never thrown into the test that is starting.
 */

/** What LeftRunning needs to be told. */
export interface LeftRunningOptions<App, Test> {
  /** The test, as a reader finds it: file:line and title. */
  named: (test: Test) => string;
  /** Says a line in the test's output. */
  say: (line: string) => void;
  /** Stops a Drashti dead, the whole process tree (helpers.ts killApp). */
  stopDead: (app: App) => Promise<void>;
  /** How long a close may take before it is stopped dead (ms). */
  waitMs?: number;
}

/** Each Drashti started in a test, and which test, until it has closed. */
export class LeftRunning<App extends { close(): Promise<void> }, Test> {
  private readonly running = new Map<App, Test>();

  constructor(private readonly options: LeftRunningOptions<App, Test>) {}

  /** `app` was started by `test`. */
  started(app: App, test: Test): void {
    this.running.set(app, test);
  }

  /** `app` has closed (or was stopped dead): no longer running. */
  closed(app: App): void {
    this.running.delete(app);
  }

  /**
   * As `now` starts a Drashti: closes each one another test started and left running, and names that test. How many
   * there were. Outside a test (`now` null) nothing can be told apart, and nothing is closed.
   */
  async closeAll(now: Test | null): Promise<number> {
    if (now === null) return 0;
    const left = [...this.running].filter(([, test]) => test !== now);
    for (const [app, test] of left) {
      this.running.delete(app);
      let closed = false;
      let error: string | null = null;
      try {
        closed = await this.closeWithin(app);
      } catch (e) {
        error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      }
      let stoppedDead = false;
      if (!closed) {
        try {
          await this.options.stopDead(app);
          stoppedDead = true;
        } catch (e) {
          error ??= (e instanceof Error ? e.message : String(e)).slice(0, 300);
        }
      }
      this.options.say(
        `LEFT_RUNNING ${JSON.stringify({ test: this.options.named(test), closed, stoppedDead, error })}`,
      );
    }
    return left.length;
  }

  /** True once it has closed; false if it has not within the wait. */
  private closeWithin(app: App): Promise<boolean> {
    const waitMs = this.options.waitMs ?? 15_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<boolean>((resolve) => {
      // A bound on closing a Drashti a test left running: past it, it is stopped dead.
      timer = setTimeout(() => resolve(false), waitMs);
    });
    return Promise.race([app.close().then(() => true), late]).finally(() => clearTimeout(timer));
  }
}
