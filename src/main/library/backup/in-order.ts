import Database from 'better-sqlite3';
import type { BrowserWindow } from 'electron';
import { existsSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { BackupStopped } from '../../backup/pooled';
import { mendInWorker, restoreInWorker } from '../../backup/read-in-worker';
import type { BackupWorker } from '../../backup/spawn-backup-worker';
import { indexesAnewAsked } from '../../db/library/background-rebuild';
import type { OpeningWork } from '../../../shared/access/access';
import { errorCode } from '../../plain-errors';
import { type RestoreOutcome, restoreWaits } from './backup';

/*
 * What a start does to the library before anything reads it: a restore asked for (or one to finish: backup.ts), or what a
 * check found put in order (an index damaged, the free pages miscounted: pages.ts). In Main that was up to half a minute
 * with nothing on any screen, after a crash too; now (alpha.31) a process of its own does it, and a small window says so.
 * - Put in order: closed, or Drashti quit, SQLite takes an unfinished step back, and the next start does it.
 * - A restore goes to its end: its window does not close, nor does Drashti quit. Killed, or the power gone, the next start
 *   finishes it or says so, as before: its steps are the same.
 * What could not be done here is done, or said, as Drashti opens, as before.
 */

/** Put in order, asked for? Only read where a crash left a journal: that is the opening's. Else nothing is left behind. */
function inOrderAsked(file: string, schema: number): boolean {
  let db: Database.Database | undefined;
  try {
    db = new Database(file, { fileMustExist: true, readonly: existsSync(`${file}-wal`), timeout: 0 });
    // One a newer Drashti wrote is not this one's to work on: the opening says so.
    return (db.pragma('user_version', { simple: true }) as number) <= schema && indexesAnewAsked(db);
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

/** Opens Drashti, once what the library needs first is done. */
export function openInOrder(o: {
  file: string;
  schema: number;
  app: string;
  worker: () => BackupWorker;
  /** The small window that says what is done. */
  window: (work: OpeningWork) => BrowserWindow;
  /** Opens Drashti, given what came of the restore; its operator window, or null when it does not open. */
  start: (restored?: () => RestoreOutcome) => BrowserWindow | null;
  startFailed: (error: unknown) => void;
  quit: () => void;
  /** A quit was asked for and not taken: a restore goes to its end. */
  quitRefused: () => void;
  /** The library was not put in order: not tried again in Main at this start, where what ended a process would end Drashti. */
  notInOrder: (error: unknown) => void;
  log: { info: (line: string) => void; warn: (line: string) => void };
}): void {
  // Asked first: a restore to finish knows the library by its files as they were left, so nothing opens it before that.
  const restoring = restoreWaits(dirname(o.file));
  if (!restoring && !inOrderAsked(o.file, o.schema)) {
    o.start();
    return;
  }
  let worker = o.worker();
  const window = o.window(restoring ? 'restore' : 'in-order');
  let opens = false;
  if (restoring)
    window.on('close', (event) => {
      // Done, and Drashti opening: it holds no quit any more.
      if (opens) return;
      event.preventDefault();
      o.quitRefused();
    });
  window.on('closed', () => {
    worker.kill();
    if (!opens) o.quit();
  });
  const restore = async (): Promise<(() => RestoreOutcome) | undefined> => {
    try {
      const outcome = await restoreInWorker(worker, {
        userData: dirname(o.file),
        schema: o.schema,
        app: o.app,
      });
      // The library that is there now can ask for it too: a backup taken though damaged, say.
      if (inOrderAsked(o.file, o.schema)) {
        worker = o.worker();
        await putInOrder();
      }
      return () => outcome;
    } catch (error) {
      // Gone without an answer: Drashti's own opening goes on from there, as after a kill.
      if (!(error instanceof BackupStopped)) return undefined;
      return () => {
        throw error;
      };
    }
  };
  const putInOrder = async (): Promise<undefined> => {
    try {
      await mendInWorker(worker, o.file);
      o.log.info('The library’s indexes were built again, as the last backup or restore asked');
    } catch (error) {
      o.log.warn(
        `${basename(o.file)} was not put in order before Drashti opened (${errorCode(error) ?? 'no code'})`,
      );
      o.notInOrder(error);
    }
  };
  void (restoring ? restore() : putInOrder())
    .then((restored) => {
      if (window.isDestroyed()) return;
      opens = true;
      const operator = o.start(restored);
      // Until there is something else to see.
      const done = () => {
        if (!window.isDestroyed()) window.destroy();
      };
      if (operator) operator.once('show', done);
      else done();
    })
    .catch(o.startFailed);
}
