import { mkdirSync, rmSync } from 'node:fs';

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

/** Remove part-files as Drashti quits, in one wait for all: whether they are gone (false: the next start removes them). */
export function removeAtQuit(paths: string | readonly string[], deps: QuitRemovalDeps = HERE): boolean {
  const started = deps.now();
  let wait = FIRST_WAIT_MS;
  let gone = true;
  for (const path of typeof paths === 'string' ? [paths] : paths)
    for (;;) {
      try {
        deps.remove(path);
        break;
      } catch (error) {
        const code = (error as { code?: unknown } | null)?.code;
        const left = QUIT_REMOVAL_MS - (deps.now() - started);
        if (typeof code !== 'string' || !STILL_HELD.has(code) || left <= 0) {
          gone = false;
          break;
        }
        deps.pause(Math.min(wait, left));
        wait *= 2;
      }
    }
  return gone;
}

/** A work file no longer needed. One still held (Windows) goes with its folder at the next start (emptyAtStart). */
export function removeWorkFile(file: string): void {
  try {
    rmSync(file, { force: true });
  } catch {
    /* What was made of it is whole all the same. */
  }
}

/**
 * A work folder emptied as Drashti starts. A file in it still held (Windows: an FFmpeg that outlived its stop, a
 * scanner) never stops Drashti starting: the folder is emptied at a later start (a22-review-combine2 S6).
 */
export function emptyAtStart(folder: string): void {
  try {
    rmSync(folder, { recursive: true, force: true });
  } catch {
    /* Left for the next start. */
  }
  try {
    mkdirSync(folder, { recursive: true });
  } catch {
    /* What works in it then says it could not write in its own folder. */
  }
}
