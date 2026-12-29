import Database from 'better-sqlite3';
import { constants, setPriority } from 'node:os';
import { dirname } from 'node:path';
import { RateGate } from '../app/rate-gate';
import { diskFreeBytes } from '../logs/disk-free';
import { indexesAnew } from '../db/library/background-rebuild';
import { checkBackup, copyLibrary, restoreInTurn, sameDisk } from '../library/backup/backup';
import { mendLibrary, readPages } from '../library/pdf/pages';
import { driveFull, errorCode, isFull } from '../plain-errors';
import { BackupStopped, pooledBackup } from './pooled';
import { type FromBackupWorker, HURRY, type ToBackupWorker } from './protocol';

/*
 * The backup worker: an Electron utility process started for each scheduled
 * backup, at the lowest priority and a limited speed, so copying the
 * library and its media never competes with the show. While the stream is
 * on air or recording the main process pauses it, and it waits.
 */

const GiB = 1024 ** 3;
const port = process.parentPort;
try {
  // One that somebody waits for goes at its full speed.
  if (!process.argv.includes(HURRY)) setPriority(constants.priority.PRIORITY_LOW);
} catch {
  // Not allowed on this system: run at normal priority (the speed limit still holds).
}

const post = (message: FromBackupWorker) => {
  port.postMessage(message);
};

let paused = false;
let cancelled = false;
let wake: (() => void) | null = null;
const resumeAll = () => {
  const w = wake;
  wake = null;
  w?.();
};

async function gate(): Promise<void> {
  while (paused && !cancelled)
    await new Promise<void>((resolve) => {
      wake = resolve;
    });
}

port.on('message', (event: { data: ToBackupWorker }) => {
  const message = event.data;
  if (message.type === 'pause') paused = true;
  else if (message.type === 'resume') {
    paused = false;
    resumeAll();
  } else if (message.type === 'cancel') {
    cancelled = true;
    resumeAll();
  } else if (message.type === 'read') {
    once(() => ({ type: 'read', pages: readPages(message.file, { readonly: message.readonly }) }));
  } else if (message.type === 'copy') {
    copyLibrary(message.file, message.to).then(() => {
      post({ type: 'copied' });
    }, failed);
  } else if (message.type === 'check') {
    once(() => ({ type: 'checked', check: checkBackup(message.folder, message.schema) }));
  } else if (message.type === 'mend') {
    once(() => {
      // An earlier start's own, still going on after Drashti alone died, ends first: then there is nothing left to do.
      const db = new Database(message.file, { fileMustExist: true, timeout: 120_000 });
      try {
        indexesAnew(db, mendLibrary);
      } finally {
        db.close();
      }
      return { type: 'mended' };
    });
  } else if (message.type === 'restore') {
    const { userData, schema, app } = message;
    once(() => ({
      type: 'restore-done',
      outcome: restoreInTurn(userData, { schema, app, now: new Date() }),
    }));
  } else {
    void run(message);
  }
});

/** One thing asked, and its answer. */
function once(answer: () => FromBackupWorker): void {
  try {
    post(answer());
  } catch (error) {
    failed(error);
  }
}

/** Said by its code and a plain message only: an error's own text can hold a path. */
function failed(error: unknown): void {
  const code = errorCode(error) ?? 'error';
  const message =
    error instanceof BackupStopped
      ? error.message
      : isFull(error)
        ? driveFull('or choose another drive', 'The backup drive')
        : code === 'EACCES' || code === 'EPERM'
          ? 'Drashti may not write to the backup folder: choose another folder, or ask the admin.'
          : code === 'ENOENT'
            ? 'The backup folder went away while it was being written (was the drive taken out?): connect it again, and back up again.'
            : 'The backup stopped. Back up again; if it stops again, choose Help › Report a Problem… (or Save Diagnostics when it can’t be sent).';
  post({ type: 'failed', code, message });
}

async function run(message: Extract<ToBackupWorker, { type: 'start' }>): Promise<void> {
  const rate = new RateGate(message.bytesPerSecond);
  let lastProgress = 0;
  try {
    const result = await pooledBackup(
      {
        ...message,
        now: new Date(message.now),
        reserveBytes: sameDisk(message.root, dirname(message.dbFile)) ? 2 * GiB : 64 * 1024 * 1024,
      },
      {
        gate,
        throttle: async (bytes) => {
          const wait = rate.take(bytes);
          if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        },
        progress: (done, total) => {
          const now = Date.now();
          if (now - lastProgress < 250 && done < total) return;
          lastProgress = now;
          post({ type: 'progress', done, total });
        },
        cancelled: () => cancelled,
        freeBytes: diskFreeBytes,
      },
    );
    post({ type: 'done', ...result });
  } catch (error) {
    failed(error);
  }
}
