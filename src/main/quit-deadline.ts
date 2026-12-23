import { Worker } from 'node:worker_threads';

/*
 * The last deadline of a quit (alpha.31). Each wait of a quit has a bound of its own, but what stops last (lifecycle.ts)
 * runs on the main thread, and some of it waits for the disk or the system: one that never comes back kept a Drashti that
 * nobody sees, for ever, and starting Drashti again only found that one. So a thread of its own, since the main one may be
 * what stands still, ends the process. It marks the quit as one on purpose first, or the next start would take it for a
 * crash and put the show back on the screens.
 */

/** Far more than a slow computer's quit takes (the stops took 2.2 s on CI's Windows, the stream's wait is 5 s at most). */
export const QUIT_DEADLINE_MS = 30_000;

/**
 * For the last step, an update's install on Windows: it reads its own signature and the installer's (30 s each at most)
 * and the installer's bytes, on a slow computer too.
 */
export const UPDATE_DEADLINE_MS = 120_000;

const DEADLINE = `
  const { parentPort, workerData } = require('node:worker_threads');
  const { writeFile } = require('node:fs');
  let mark = workerData.mark;
  const end = () => {
    // Never waited for: the disk may be what does not answer.
    setTimeout(() => process.kill(process.pid, 'SIGKILL'), 1000);
    if (mark) writeFile(mark.file, mark.text, () => undefined);
  };
  let timer = setTimeout(end, workerData.ms);
  parentPort.on('message', ({ ms, mark: next }) => {
    mark = next;
    clearTimeout(timer);
    timer = setTimeout(end, ms);
  });
`;

export interface QuitDeadline {
  /** The next part of the quit has `ms`, from now; with no `mark`, none is written any more (the quit is marked). */
  later(ms: number, mark?: { file: string; text: string } | null): void;
  /** The quit was refused: Drashti runs on. */
  stop(): void;
}

/** From here the process ends within `ms`, whatever its main thread does. Never throws: the quit's steps come first. */
export function quitDeadline(
  mark: { file: string; text: string } | null,
  ms = QUIT_DEADLINE_MS,
): QuitDeadline | null {
  try {
    const worker = new Worker(DEADLINE, { eval: true, workerData: { mark, ms } });
    worker.on('error', () => undefined);
    worker.unref();
    return {
      later: (more, next = null) => {
        worker.postMessage({ ms: more, mark: next });
      },
      stop: () => {
        void worker.terminate();
      },
    };
  } catch {
    // No thread to be had: the quit goes without a last deadline, as before alpha.31.
    return null;
  }
}
