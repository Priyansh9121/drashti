/*
 * S14 (gatekeeper27's row; the lead's decision A of 14:15 and its design of 15:49, 3 Dec 2026): Drashti's quit waits,
 * with a bound, for the stream's FFmpegs to be gone. Before, will-quit told the stream worker to stop and Electron
 * ended at once, and the worker (an Electron utility process) with it. So the worker's own stop (worker/pipeline.ts:
 * its FFmpegs let go, SIGTERM at 2.5 s, SIGKILL at 3.25 s, each recording's file closed, its exit at 3.5 s at the most)
 * never had its time: the encoder and the connections were left to end by themselves once their pipe broke, and a
 * recording's last part could miss its end.
 */

/** How a quit's wait for the stream ended: every worker gone, or the bound reached first. */
export type StreamQuitEnd = 'gone' | 'late';

/**
 * The most a quit waits for the stream's workers to be gone: more than a worker's own cap (worker/pipeline.ts
 * STOP_EXIT_MS, 3.5 s), so that cap always comes first.
 */
export const QUIT_STREAM_MS = 5000;

/**
 * will-quit's first step (index.ts). When the stream has a worker to wait for (StreamService.endForQuit), this pass of
 * the quit is held (preventDefault), and Drashti quits again once the worker has gone or the bound has passed. That
 * next pass has nothing to wait for and stops everything as before (stops.run(), the update's install at quit among
 * them). A quit asked again while it waits holds that pass too, and Drashti quits again only once. Once its wait has
 * settled, no pass is ever held again, even were the stream given a new worker meanwhile (the lead's addition 2). True
 * when this pass is held.
 */
export function streamQuitHold(o: {
  wait: () => Promise<StreamQuitEnd> | null;
  quitAgain: () => void;
  now: () => number;
  log: (level: 'info' | 'warn', line: string) => void;
}): (event: { preventDefault(): void }) => boolean {
  let held = false;
  let settled = false;
  return (event) => {
    if (settled) return false;
    const wait = o.wait();
    if (!wait) return false;
    event.preventDefault();
    if (held) return true;
    held = true;
    const from = o.now();
    void wait.then((end) => {
      settled = true;
      const ms = String(Math.round(o.now() - from));
      if (end === 'gone') o.log('info', `Quit: the stream's FFmpegs had gone after ${ms} ms`);
      else o.log('warn', `Quit: the stream had not stopped after ${ms} ms; quitting without it`);
      o.quitAgain();
    });
    return true;
  };
}
