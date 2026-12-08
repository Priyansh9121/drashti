import { rmSync } from 'node:fs';

/*
 * A part-file removed as Drashti quits, just after the FFmpeg writing it was killed (ConvertService.close: a part
 * being saved as an MP4, a copy being made). On Windows kill() is TerminateProcess, which only begins the end: the file
 * stays held until the process has gone, so a removal straight after was refused (EBUSY, or EPERM while it is being
 * deleted) and, Drashti gone before FFmpeg's close was heard, the part-file stayed beside the file chosen until the
 * next start (rc1's quit.spec.ts:260 on CI's Windows VM, run 48043492249). Now it is tried again while it is refused
 * so, each wait twice the one before, QUIT_REMOVAL_MS at most in all, as the start-up sweep waits for a killed
 * program before removing its part-file (system/leftovers.ts). Any other refusal, or one still refused then, is left
 * to the next start, as before. A Mac removes a file still open at once: one try, no wait.
 */

/** The longest a quit waits for one part-file's writer to let go of it. */
export const QUIT_REMOVAL_MS = 2000;
/** The first wait; each one after is twice the one before (25, 50, 100, … ms). */
const FIRST_WAIT_MS = 25;
/** What Windows refuses a file still held with (libuv's names, as rmSync's own retries count them). */
const STILL_HELD = new Set(['EBUSY', 'EPERM']);

/** What a removal at quit needs: the tests play Windows' refusals and the clock. */
export interface QuitRemovalDeps {
  /** Remove it (throwing as rmSync does). */
  remove(path: string): void;
  /** Wait this long, here and now. */
  pause(ms: number): void;
  /** Now, in ms. */
  now(): number;
}

const HERE: QuitRemovalDeps = {
  remove: (path) => {
    rmSync(path, { recursive: true, force: true });
  },
  pause: (ms) => {
    // Synchronous on purpose: Drashti is quitting, and its stops run one after another (lifecycle.ts).
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  },
  now: () => performance.now(),
};

/** Remove a part-file as Drashti quits: whether it is gone (false: the next start removes it). */
export function removeAtQuit(path: string, deps: QuitRemovalDeps = HERE): boolean {
  const started = deps.now();
  let wait = FIRST_WAIT_MS;
  for (;;) {
    try {
      deps.remove(path);
      return true;
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      const left = QUIT_REMOVAL_MS - (deps.now() - started);
      if (typeof code !== 'string' || !STILL_HELD.has(code) || left <= 0) return false;
      deps.pause(Math.min(wait, left));
      wait *= 2;
    }
  }
}
