import { join } from 'node:path';
import { log } from '../logs/log';
import { type FromBackupWorker, HURRY, type ToBackupWorker } from './protocol';
import { forkUtility } from '../app/utility-fork';

export interface BackupWorker {
  post(message: ToBackupWorker): void;
  onMessage(listener: (message: FromBackupWorker) => void): void;
  onExit(listener: (code: number) => void): void;
  kill(): void;
}

/** A backup worker as an Electron utility process (the built worker sits beside the main bundle); `hurry`: somebody waits. */
export function spawnBackupWorker(hurry = false): BackupWorker {
  const child = forkUtility(join(__dirname, 'backup-worker.js'), hurry ? [HURRY] : [], {
    serviceName: 'Drashti backup',
    stdio: 'pipe',
  });
  child.stdout?.on('data', (data: Buffer) => {
    log.info(`[backup] ${data.toString().trimEnd()}`);
  });
  child.stderr?.on('data', (data: Buffer) => {
    log.warn(`[backup] ${data.toString().trimEnd()}`);
  });
  let spawned = false;
  const pending: ToBackupWorker[] = [];
  child.once('spawn', () => {
    spawned = true;
    for (const message of pending.splice(0)) child.postMessage(message);
  });
  return {
    post: (message) => {
      if (spawned) child.postMessage(message);
      else pending.push(message);
    },
    onMessage: (listener) => {
      child.on('message', (message: unknown) => {
        listener(message as FromBackupWorker);
      });
    },
    onExit: (listener) => {
      child.on('exit', listener);
    },
    kill: () => {
      child.kill();
    },
  };
}
