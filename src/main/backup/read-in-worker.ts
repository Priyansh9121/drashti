import type { BackupCheck, RestoreOutcome } from '../library/backup/backup';
import type { Pages } from '../library/pdf/pages';
import { BackupStopped } from './pooled';
import type { FromBackupWorker, ToBackupWorker } from './protocol';
import type { BackupWorker } from './spawn-backup-worker';

/** A drive that hangs answers never: no backup and no restore could begin until Drashti was started again. */
const DEADLINE_MS = 10 * 60_000;

/** What a backup worker of its own says to one thing asked, and its end with that; in `ms`, when given. */
function answerOf<T extends FromBackupWorker['type']>(
  worker: BackupWorker,
  ask: ToBackupWorker,
  type: T,
  ms?: number,
): Promise<Extract<FromBackupWorker, { type: T }>> {
  return new Promise((resolve, reject) => {
    const deadline =
      ms === undefined
        ? undefined
        : setTimeout(() => {
            reject(new Error('The library was not read in time.'));
            worker.kill();
          }, ms);
    worker.onMessage((message) => {
      clearTimeout(deadline);
      if (message.type === type) resolve(message as Extract<FromBackupWorker, { type: T }>);
      else if (message.type === 'failed') reject(new BackupStopped(message.code, message.message));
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
 * A library file read whole (library/pdf/pages.ts) in a backup worker of its own, for a backup or a restore by hand: a large
 * one, or one on a slow stick, never holds the show up (alpha.31).
 */
export async function readInWorker(
  worker: BackupWorker,
  file: string,
  readonly: boolean,
  ms = DEADLINE_MS,
): Promise<Pages> {
  return (await answerOf(worker, { type: 'read', file, readonly }, 'read', ms)).pages;
}

/** The library copied to a backup's drive, in a backup worker of its own (alpha.33): the show never waits for a stick. */
export async function copyInWorker(worker: BackupWorker, file: string, to: string): Promise<void> {
  await answerOf(worker, { type: 'copy', file, to }, 'copied', DEADLINE_MS);
}

/** A backup looked at (library/backup/backup.ts checkBackup) in a backup worker of its own: it may list thousands of files. */
export async function checkInWorker(
  worker: BackupWorker,
  folder: string,
  schema: number,
): Promise<BackupCheck> {
  return (await answerOf(worker, { type: 'check', folder, schema }, 'checked', DEADLINE_MS)).check;
}

/** The library put in order (library/backup/in-order.ts) in a backup worker of its own. */
export async function mendInWorker(worker: BackupWorker, file: string): Promise<void> {
  await answerOf(worker, { type: 'mend', file }, 'mended');
}

/** The restore a start has to do, in a backup worker of its own: gigabytes from a slow stick at times, so no deadline. */
export async function restoreInWorker(
  worker: BackupWorker,
  ask: Omit<Extract<ToBackupWorker, { type: 'restore' }>, 'type'>,
): Promise<RestoreOutcome> {
  return (await answerOf(worker, { type: 'restore', ...ask }, 'restore-done')).outcome;
}
