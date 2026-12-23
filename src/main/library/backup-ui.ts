import type { BrowserWindow, MessageBoxOptions, MessageBoxReturnValue, OpenDialogOptions } from 'electron';
import { dialog } from 'electron';
import { existsSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, relative } from 'node:path';
import { leftOutText } from '../../shared/backups';
import { formatBytes } from '../../shared/format';
import type { TaskProgress } from '../../shared/app-info';
import { plural } from '../../shared/text';
import { BackupStopped, LIBRARY_DAMAGED } from '../backup/pooled';
import { searchAnewAtStart } from '../db/background-rebuild';
import type { Db } from '../db/database';
import { diskFreeBytes } from '../import/media-store';
import { ORIGINALS_DIR, retainedOriginals } from '../import/originals-store';
import {
  backupLibrary,
  checkBackup,
  copyDamagedLibrary,
  filesIn,
  LIBRARY_FILE,
  requestRestore,
  sameDisk,
} from './backup';
import type { FileUse } from '../plain-errors';
import { fileProblem } from '../plain-errors';

/*
 * File > Back Up Library… and Restore Library…: the questions the operator
 * is asked, around the work in backup.ts. Log lines carry counts, never
 * names or paths.
 */

export interface BackupUi {
  parent: () => BrowserWindow | null;
  db: Db;
  userData: string;
  mediaDir: string;
  version: string;
  schema: number;
  notice: (text: string) => void;
  progress: (progress: TaskProgress | null) => void;
  /** The copy of the library read back (backup/check-by-hand.ts): it throws BackupStopped where that is not whole. */
  check: (copy: string, library: string) => Promise<'whole' | 'search'>;
  /** Quit on purpose, with nothing live and without the usual question, and start again. */
  restart: () => void;
  log: { info: (message: string) => void; warn: (message: string) => void };
  /** Free bytes on a disk: its own, unless a test stands in. */
  freeBytes?: (dir: string) => number;
}

const GiB = 1024 ** 3;

const openDialog = (ui: BackupUi, options: OpenDialogOptions) => {
  const parent = ui.parent();
  return parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
};
const messageBox = (ui: BackupUi, options: MessageBoxOptions): Promise<MessageBoxReturnValue> => {
  const parent = ui.parent();
  return parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options);
};

const inside = (child: string, parent: string) => {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};
const bytesOf = (file: string) => (existsSync(file) ? statSync(file).size : 0);
const errorCode = (error: unknown) =>
  error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'error';

let busy = false;

/** A backup made by hand is running (a scheduled one waits for it). */
export const handBackupRunning = (): boolean => busy;

/** Run one of the flows; anything unexpected is told to the operator, and logged by its code only. */
async function guarded(
  ui: BackupUi,
  what: string,
  use: FileUse,
  flow: (ui: BackupUi) => Promise<void>,
): Promise<void> {
  try {
    await flow(ui);
  } catch (error) {
    ui.log.warn(`${what} stopped unexpectedly (${errorCode(error)})`);
    ui.notice(`${what} stopped. ${fileProblem(error, use)}`);
  }
}

/** Back up the library (and the media, if the operator wants) into a folder they choose. */
export const backUp = (ui: BackupUi) => guarded(ui, 'Backing up', 'write', backUpFlow);

/** Restore the library from a backup folder: checked, asked once, then done at a restart. */
export const restore = (ui: BackupUi) => guarded(ui, 'Restoring', 'read', restoreFlow);

async function backUpFlow(ui: BackupUi): Promise<void> {
  if (busy) {
    ui.notice('A backup is already running.');
    return;
  }
  const pick = await openDialog(ui, {
    title: 'Back Up the Library',
    message: 'Choose where to put the backup. A drive other than this computer’s own is best.',
    buttonLabel: 'Back Up Here',
    properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
  });
  const into = pick.canceled ? undefined : pick.filePaths[0];
  if (!into) return;
  if (inside(into, ui.mediaDir) || inside(into, ui.userData)) {
    await messageBox(ui, {
      type: 'warning',
      message: 'Choose a folder outside Drashti’s own data folder',
      detail: 'A backup kept with the library it backs up is lost with it.',
      buttons: ['OK'],
    });
    return;
  }
  try {
    await backUpInto(ui, into);
  } catch (error) {
    if (!libraryDamaged(error)) throw error;
    await offerDamagedCopy(ui, into);
  }
}

/** Whether the library file itself is what is damaged: the check said so, or SQLite as it was read. */
const libraryDamaged = (error: unknown) =>
  errorCode(error) === 'damaged' || /^SQLITE_(?:CORRUPT|NOTADB)/u.test(errorCode(error));

/** The library is damaged (alpha.31): no backup is made of it, only a copy for its repair, where the person wants one. */
async function offerDamagedCopy(ui: BackupUi, into: string): Promise<void> {
  ui.log.warn('The library file is damaged: no backup was made of it');
  const answer = await messageBox(ui, {
    type: 'warning',
    message: 'Nothing was backed up',
    detail: `${LIBRARY_DAMAGED}\n\nWhoever repairs the library needs a copy of it as it is now. Such a copy is not a backup, and Drashti never restores it.`,
    buttons: ['Copy for Repair', 'Close'],
    defaultId: 1,
    cancelId: 1,
  });
  if (answer.response !== 0) return;
  ui.notice(
    `The damaged library was copied, for its repair only, to ${await copyDamagedLibrary(ui.db, into, new Date())}`,
  );
}

async function backUpInto(ui: BackupUi, into: string): Promise<void> {
  // The original documents (the PDF and PowerPoint files kept for editing) go with the library, even without
  // the media (alpha.15): counted with it, and not again with the media.
  const originals = retainedOriginals(ui.db);
  const originalBytes = originals.reduce((sum, original) => sum + original.bytes, 0);
  const media = (await filesIn(ui.mediaDir)).filter((f) => f.path.split(/[\\/]/u)[0] !== ORIGINALS_DIR);
  const mediaBytes = media.reduce((sum, f) => sum + f.bytes, 0);
  const libraryBytes =
    bytesOf(join(ui.userData, LIBRARY_FILE)) + bytesOf(join(ui.userData, `${LIBRARY_FILE}-wal`));
  const answer = await messageBox(ui, {
    type: 'question',
    message: 'Back up the library?',
    detail: `A new folder in “${basename(into)}” gets the library: presentations, playlists, themes, props, timers, screens and settings${
      originals.length ? `, and ${plural(originals.length, 'original document')} kept for editing` : ''
    } (${formatBytes(libraryBytes + originalBytes)}).`,
    ...(media.length > 0
      ? {
          checkboxLabel: `Include the media: ${media.length.toLocaleString('en')} pictures, videos and sounds (${formatBytes(mediaBytes)})`,
          checkboxChecked: true,
        }
      : {}),
    buttons: ['Back Up', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
  });
  if (answer.response !== 0) return;
  const withMedia = media.length > 0 && answer.checkboxChecked;

  // Room for it, keeping 2 GB free when it is the library's own disk (as imports do).
  const needed = libraryBytes + originalBytes + (withMedia ? mediaBytes : 0);
  const reserve = sameDisk(into, ui.userData) ? 2 * GiB : 64 * 1024 * 1024;
  const usable = Math.max(0, (ui.freeBytes ?? diskFreeBytes)(into) - reserve);
  if (needed > usable) {
    await messageBox(ui, {
      type: 'warning',
      message: 'There is not enough room there',
      detail: `The backup needs ${formatBytes(needed)}, and ${formatBytes(usable)} can be used there${
        reserve > GiB ? ' (Drashti keeps 2 GB free on its own disk)' : ''
      }. Choose another drive${withMedia ? ', or leave out the media' : ''}.`,
      buttons: ['OK'],
    });
    return;
  }

  busy = true;
  const started = Date.now();
  let shown = 0;
  const found = { searchDamaged: false };
  try {
    const {
      folder,
      mediaFiles,
      originalsLeftOut = [],
    } = await backupLibrary(ui.db, into, {
      mediaDir: withMedia ? ui.mediaDir : null,
      app: ui.version,
      schema: ui.schema,
      now: new Date(),
      check: async (copy) => {
        found.searchDamaged = (await ui.check(copy, join(ui.userData, LIBRARY_FILE))) === 'search';
      },
      // A quick backup shows no bar; a long one updates it a few times a second.
      onProgress: (done, total) => {
        const now = Date.now();
        if (now - started < 500 || now - shown < 250) return;
        shown = now;
        ui.progress({
          label: `Backing up the media: ${formatBytes(done)} of ${formatBytes(total)}`,
          fraction: total > 0 ? done / total : 1,
        });
      },
    });
    ui.log.info(
      `Library backed up (${withMedia ? `with ${String(mediaFiles)} media file(s)` : 'without media'}, ${String(Math.round((Date.now() - started) / 1000))} s)`,
    );
    if (originalsLeftOut.length) {
      ui.log.warn(
        `The backup left out ${String(originalsLeftOut.length)} original document(s), missing or damaged in the library`,
      );
      // Told once it has finished (alpha.15): the backup went ahead without them.
      ui.notice(`Library backed up to ${folder}, but ${leftOutText(originalsLeftOut)}`);
    } else ui.notice(`Library backed up to ${folder}`);
  } catch (error) {
    if (libraryDamaged(error)) throw error;
    ui.log.warn(`The backup did not finish (${errorCode(error)})`);
    ui.notice(
      error instanceof BackupStopped
        ? error.message
        : errorCode(error) === 'ENOSPC'
          ? 'The backup did not finish: the drive is full. Nothing was left there.'
          : 'The backup did not finish (see the log). Nothing was left there.',
    );
  } finally {
    busy = false;
    ui.progress(null);
  }
  if (found.searchDamaged) {
    ui.log.warn('A search index of the library is damaged: both are built again at the next start');
    searchAnewAtStart(ui.db);
  }
}

async function restoreFlow(ui: BackupUi): Promise<void> {
  if (busy) {
    ui.notice('Wait for the backup to finish first.');
    return;
  }
  const pick = await openDialog(ui, {
    title: 'Restore the Library',
    message: 'Choose a backup folder (“Drashti backup” and its date).',
    buttonLabel: 'Choose',
    properties: ['openDirectory'],
  });
  const from = pick.canceled ? undefined : pick.filePaths[0];
  if (!from) return;
  const refused = async (why: { code: string; message: string }) => {
    ui.log.warn(`A backup was refused for restoring (${why.code})`);
    await messageBox(ui, {
      type: 'warning',
      message: 'That folder cannot be restored',
      detail: why.message,
      buttons: ['OK'],
    });
  };
  const check = checkBackup(from, ui.schema);
  if (!check.ok) return refused(check);
  const made = new Date(check.note.createdAt);
  const when = Number.isNaN(made.getTime())
    ? ''
    : ` (made ${made.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })})`;
  const answer = await messageBox(ui, {
    type: 'warning',
    message: `Restore the library from “${basename(from)}”?`,
    detail: [
      check.media
        ? `The library and its media go back to how they were in this backup${when}.`
        : `The library goes back to how it was in this backup${when}. It has no media, so the media folder stays as it is.`,
      ...(check.note.originalsLeftOut?.length ? [leftOutText(check.note.originalsLeftOut)] : []),
      `The library you have now${check.media ? ' and its media are' : ' is'} kept in Drashti’s data folder, under Backups, so nothing is lost.`,
      'Drashti restarts to do it: the screens go black while it restarts, and nothing is on them afterwards.',
    ].join('\n\n'),
    buttons: ['Restore and Restart', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  });
  if (answer.response !== 0) return;
  // Read whole only now that the screens may go black: Drashti answers nothing meanwhile (alpha.31).
  const whole = checkBackup(from, ui.schema, true);
  if (!whole.ok) return refused(whole);
  requestRestore(ui.userData, from);
  ui.log.info(
    `Restore asked for (${check.media ? 'with' : 'without'} media, schema ${String(check.schema)}); restarting`,
  );
  ui.restart();
}
