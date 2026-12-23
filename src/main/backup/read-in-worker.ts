import type { Pages } from '../library/pages';
import { BackupStopped } from './pooled';
import type { FromBackupWorker, ToBackupWorker } from './protocol';
import type { BackupWorker } from './spawn-backup-worker';

/** A drive that hangs answers never: no backup and no restore could begin until Drashti was started again. */
const DEADLINE_MS = 10 * 60_000;

/** What a backup worker of its own says to one thing asked, and its end with that. */
function answerOf(worker: BackupWorker, ask: ToBackupWorker, ms: number): Promise<FromBackupWorker> {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => {
      reject(new Error('The library was not read in time.'));
      worker.kill();
    }, ms);
    worker.onMessage((message) => {
      clearTimeout(deadline);
      if (message.type === 'failed') reject(new BackupStopped(message.code, message.message));
      else resolve(message);
      worker.kill();
    });
    // After an answer this changes nothing.
    worker.onExit((code) => {
      clearTimeout(deadline);
      reject(new Error(`The backup process stopped before its answer (${String(code)}).`));
    });
    worker.post(ask);
  });
}

/**
 * A library file read whole (library/pages.ts) in a backup worker of its own, for a backup or a restore by hand: a large
 * one, or one on a slow stick, never holds the show up (alpha.31).
 */
export async function readInWorker(
  worker: BackupWorker,
  file: string,
  readonly: boolean,
  ms = DEADLINE_MS,
): Promise<Pages> {
  const answer = await answerOf(worker, { type: 'read', file, readonly }, ms);
  if (answer.type !== 'read') throw new Error('The backup process answered something else.');
  return answer.pages;
}

/** The library put in order (library/in-order.ts) in a backup worker of its own. */
export async function mendInWorker(worker: BackupWorker, file: string): Promise<void> {
  await answerOf(worker, { type: 'mend', file }, DEADLINE_MS);
}
