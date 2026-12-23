import { BackupStopped } from './pooled';
import type { BackupWorker } from './spawn-backup-worker';

/**
 * A backup made by hand (File, Back Up Library…): its copy of the library read back as a scheduled one's is, in a backup
 * worker of its own, so a large library never holds the show up (alpha.31).
 */
export function checkByHand(
  worker: BackupWorker,
  copy: string,
  library: string,
): Promise<'whole' | 'search'> {
  return new Promise((resolve, reject) => {
    worker.onMessage((message) => {
      if (message.type === 'checked') resolve(message.pages);
      else if (message.type === 'failed')
        reject(
          message.code === 'damaged' || message.code === 'bad-copy'
            ? new BackupStopped(message.code, message.message)
            : Object.assign(new Error(message.message), { code: message.code }),
        );
      worker.kill();
    });
    // After an answer this changes nothing.
    worker.onExit((code) => {
      reject(new Error(`The backup process stopped before its answer (${String(code)}).`));
    });
    worker.post({ type: 'check', copy, library });
  });
}
