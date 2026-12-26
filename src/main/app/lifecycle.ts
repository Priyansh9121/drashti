/*
 * What Drashti stops as it quits, in one ordered list (Session 23). Each
 * service adds its stop as it is made; at quit the services stop in reverse
 * order (the last made first, so nothing stops before what uses it), each on
 * its own, so one that fails is logged and the rest still stop. Then come the
 * steps that must be last, in the order given: the later writes, the library,
 * the clean-quit mark and an update's install (its installer may close
 * Drashti as it starts).
 *
 * Before, each service had its own `will-quit` listener, run in the order
 * they were registered: the library closed first (its listener was registered
 * before the show started), the stream service then threw reading it, and the
 * throw skipped every quit step after it, the update's install included.
 *
 * Each stop is timed on Drashti's own clock (12 Nov 2026), so a slow quit's
 * log names the stop that was slow: on CI's Windows the stops once took
 * 2,219 ms in all, and nothing said which.
 */

export type StopFn = () => unknown;

interface Stop {
  name: string;
  stop: StopFn;
}

/** How long one stop took as Drashti quit, in ms on Drashti's own clock. */
export interface StopTime {
  name: string;
  ms: number;
}

/** Each stop's time as the log says it, in the order they ran: "events out 0, library 12" (ms, rounded). */
export function stopTimes(times: readonly StopTime[]): string {
  return times.map((t) => `${t.name} ${String(Math.round(t.ms))}`).join(', ');
}

export class StopList {
  private readonly services: Stop[] = [];
  private readonly last: Stop[] = [];
  private stopped = false;
  private readonly took: StopTime[] = [];

  constructor(
    private readonly onError: (name: string, error: unknown) => void,
    /** Drashti's own clock in ms (monotonic): each stop is timed on it. */
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** A service: stopped before everything added before it. */
  add(name: string, stop: StopFn): void {
    this.services.push({ name, stop });
  }

  /** A step after every service, in the order these are added (the later writes, the library, the clean-quit mark). */
  addLast(name: string, stop: StopFn): void {
    this.last.push({ name, stop });
  }

  /** Whether the list has run (Drashti is quitting). */
  get done(): boolean {
    return this.stopped;
  }

  /** How long each stop took, in the order they ran (none until the list has run). */
  get times(): readonly StopTime[] {
    return this.took;
  }

  /** Stop everything, once. The names of the stops that failed. */
  run(): string[] {
    if (this.stopped) return [];
    this.stopped = true;
    const failed: string[] = [];
    for (const { name, stop } of [...[...this.services].reverse(), ...this.last]) {
      const started = this.now();
      let threw: { error: unknown } | null = null;
      try {
        const result = stop();
        // Asynchronous stops (closing a worker's server) go on as Drashti quits; a failure is still logged.
        if (result instanceof Promise)
          result.catch((error: unknown) => {
            this.onError(name, error);
          });
      } catch (error) {
        threw = { error };
      }
      // The stop's own time: logging its failure comes after.
      this.took.push({ name, ms: this.now() - started });
      if (threw) {
        failed.push(name);
        this.onError(name, threw.error);
      }
    }
    return failed;
  }
}

/** A window's end-of-session event, as a BrowserWindow gives it (Windows only; Electron 44's WindowSessionEndEvent). */
export interface SessionEndSource {
  once(event: 'session-end', listener: (event?: { reasons?: readonly string[] }) => void): unknown;
}

/** Only Drashti asked to close (Restart Manager, for an installer or Windows servicing): the session goes on. */
const onlyDrashti = (event?: { reasons?: readonly string[] }): boolean => {
  const reasons = event?.reasons ?? [];
  return reasons.length > 0 && reasons.every((reason) => reason === 'close-app');
};

/** A window's question before the session ends, as a BrowserWindow gives it (Windows only). */
export interface SessionEndQuestion {
  on(
    event: 'query-session-end',
    listener: (event: { reasons?: readonly string[]; preventDefault(): void }) => void,
  ): unknown;
}

/**
 * Windows asks before it shuts down, restarts or signs out (alpha.31). With changes not saved in an editor it was let go
 * on, and they were gone without a word, where a quit asks. Now it waits, as for any program with work open: the person
 * saves, or tells Windows to go on all the same. `unsavedFirst` brings the editor forward and says so, when there is one.
 */
export function holdSessionEnd(win: SessionEndQuestion, unsavedFirst: () => boolean): void {
  win.on('query-session-end', (event) => {
    if (!onlyDrashti(event) && unsavedFirst()) event.preventDefault();
  });
}

/** What Drashti does first as Windows ends the session, before the quit's stops. */
export interface SessionEndSteps {
  /** An update set to install at quit waits for the next quit: Windows would end its installer half-way. */
  holdUpdate: () => void;
  /** The clean-quit mark, written to the disk at once (the live writer's markClean). */
  markClean: () => void;
  /** The log's lines written to the disk at once, last: Windows ends the process before the log's own writes come. */
  flushLog?: () => void;
}

/**
 * Windows ends the session with Drashti open (shut down, restart, sign out; bh-review S3, alpha.29): Electron sends no
 * before-quit or will-quit then, only the window's 'session-end', and Windows ends the process soon after. Before,
 * the clean-quit mark was never written, so a start within RECOVERY_MAX_AGE_MS (two services in a day, the computer
 * shut down between them) took it for a crash and put the last show back on the screens, its sound in the hall.
 * The mark comes first, as it is the one thing the next start reads (markClean writes it to the disk at once), then
 * everything stops as at a quit; the list runs once, so a will-quit after it changes nothing.
 */
export function stopAtSessionEnd(
  win: SessionEndSource,
  steps: SessionEndSteps,
  stops: StopList,
  log: (line: string) => void,
): void {
  const onEnd = (event?: { reasons?: readonly string[] }) => {
    // Only Drashti asked to close ('close-app' alone: Restart Manager, for an installer or Windows servicing): the
    // session goes on, so the show does, as in alpha.28 (K21's final review), and the next real end is still handled.
    if (onlyDrashti(event)) {
      log(
        'Windows asked Drashti to close (close-app: an installer or Windows servicing needs one of its files), but the session goes on, and so does the show',
      );
      win.once('session-end', onEnd);
      return;
    }
    log('Windows is ending the session (shut down, restart or sign out): Drashti stops as at a quit');
    for (const [what, step] of [
      ['An update could not be held for the next quit', steps.holdUpdate],
      ['The clean-quit mark could not be written', steps.markClean],
    ] as const) {
      try {
        step();
      } catch (error) {
        log(`${what} as Windows ended the session: ${String(error)}`);
      }
    }
    stops.run();
    steps.flushLog?.();
  };
  win.once('session-end', onEnd);
}
