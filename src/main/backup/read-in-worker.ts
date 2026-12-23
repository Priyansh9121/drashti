import type { Pages } from '../library/pages';
import { BackupStopped } from './pooled';
import type { BackupWorker } from './spawn-backup-worker';

/**
 * A library file read whole (library/pages.ts) in a backup worker of its own, for a backup or a restore by hand: a large
 * one, or one on a slow stick, never holds the show up (alpha.31).
 */
export function readInWorker(worker: BackupWorker, file: string, readonly: boolean): Promise<Pages> {
  return new Promise((resolve, reject) => {
    worker.onMessage((message) => {
      if (message.type === 'read') resolve(message.pages);
      else if (message.type === 'failed') reject(new BackupStopped(message.code, message.message));
      worker.kill();
    });
    // After an answer this changes nothing.
    worker.onExit((code) => {
      reject(new Error(`The backup process stopped before its answer (${String(code)}).`));
    });
    worker.post({ type: 'read', file, readonly });
  });
}
