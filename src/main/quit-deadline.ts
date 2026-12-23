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

const DEADLINE = `
  const { workerData } = require('node:worker_threads');
  const { writeFile } = require('node:fs');
  setTimeout(() => {
    // Never waited for: the disk may be what does not answer.
    setTimeout(() => process.kill(process.pid, 'SIGKILL'), 1000);
    if (workerData.mark) writeFile(workerData.mark.file, workerData.mark.text, () => undefined);
  }, workerData.ms);
`;

/** From here the process ends within `ms`, whatever its main thread does. */
export function quitDeadline(mark: { file: string; text: string } | null, ms = QUIT_DEADLINE_MS): void {
  new Worker(DEADLINE, { eval: true, workerData: { mark, ms } }).unref();
}
