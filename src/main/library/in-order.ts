import Database from 'better-sqlite3';
import type { BrowserWindow } from 'electron';
import { existsSync } from 'node:fs';
import { mendInWorker } from '../backup/read-in-worker';
import type { BackupWorker } from '../backup/spawn-backup-worker';
import { indexesAnewAsked } from '../db/background-rebuild';
import { errorCode } from '../plain-errors';

/*
 * What a check asked for (an index damaged, the free pages miscounted: pages.ts) is put in order at the next start, before
 * anything reads the library. In Main that was 5 to 20 s with nothing on any screen, after a crash too; now (alpha.31) a
 * process of its own does it, and a small window says so. Closed, or Drashti quit: SQLite takes an unfinished step back, and
 * the next start does it. What cannot be done here is said by the opening of the library, as before.
 */

/** Asked for? Only read where a crash left a journal: that is the opening's. Else nothing is left beside the library. */
function asked(file: string): boolean {
  let db: Database.Database | undefined;
  try {
    db = new Database(file, { fileMustExist: true, readonly: existsSync(`${file}-wal`), timeout: 0 });
    return indexesAnewAsked(db);
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

/** Opens Drashti, the library put in order first where that is asked for. */
export function openInOrder(o: {
  file: string;
  worker: () => BackupWorker;
  /** The small window that says what is done. */
  window: () => BrowserWindow;
  /** Opens Drashti: its operator window, or null when it does not open. */
  start: () => BrowserWindow | null;
  startFailed: (error: unknown) => void;
  quit: () => void;
  log: { info: (line: string) => void; warn: (line: string) => void };
}): void {
  if (!asked(o.file)) {
    o.start();
    return;
  }
  const worker = o.worker();
  const window = o.window();
  let opens = false;
  window.on('closed', () => {
    worker.kill();
    if (!opens) o.quit();
  });
  void mendInWorker(worker, o.file)
    .then(
      () => {
        o.log.info('The library’s indexes were built again, as the last backup or restore asked');
      },
      (error: unknown) => {
        o.log.warn(
          `The library was not put in order before Drashti opened (${errorCode(error) ?? 'no code'})`,
        );
      },
    )
    .then(() => {
      if (window.isDestroyed()) return;
      opens = true;
      const operator = o.start();
      // Until there is something else to see.
      const done = () => {
        if (!window.isDestroyed()) window.destroy();
      };
      if (operator) operator.once('show', done);
      else done();
    })
    .catch(o.startFailed);
}
