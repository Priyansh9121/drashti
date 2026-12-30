import Database from 'better-sqlite3';
import { readCaptionFile } from '../media/video-captions';
import { randomUUID } from 'node:crypto';
import type { PicturesResult } from '../../../shared/slides/pictures';
import type { DisplayCandidate, DisplayResult } from '../../media/pictures/display-copies';
import type { ImportProgress } from '../../../shared/library/import';
import { constants, setPriority } from 'node:os';
import { sep } from 'node:path';
import { beginImmediately, type Db } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { schemaVersion } from '../../db/base/migrate';
import { readInfo } from '../../convert/plan/read-info';
import { unsavedWords } from '../../library/library-problem';
import { fileProblem } from '../../plain-errors';
import { exportKirtanBundle } from '../kirtans/kirtan-bundle';
import { MediaStore } from '../media/media-store';
import { OfficeCopies, officeCopiesFile } from '../deck/leftovers';
import { forLog, runImport } from './pipeline';
import { lockPriority } from './lock-priority';
import { runRelink } from '../media/relink';
import type { ExportKirtansMessage, FromWorker, StartMessage, ToWorker } from './protocol';

/*
 * The import worker: an Electron utility process started for each import
 * run. It has its own connection to the library (WAL lets the main process
 * keep reading while it writes) and exits when the run ends, so parsing and
 * copying never compete with the show in the main process.
 */

const port = process.parentPort;

// The lowest priority: whenever the computer is busy, the show's processes (main, outputs, the
// GPU process) come first, and the import uses what is left. On a 3-core CI Mac, below-normal
// priority still let a CPU-bound import delay output frames now and then.
try {
  setPriority(constants.priority.PRIORITY_LOW);
} catch {
  // Not allowed on this system: run at normal priority.
}
/** The worker's priority while it holds the library's write lock (Session 58): normal on Windows, else as it is. */
const lockHold = (): { holdingLock?: (on: boolean) => void } => {
  const holding = lockPriority(process.platform, (priority) => {
    setPriority(priority);
  });
  return holding ? { holdingLock: holding } : {};
};
const cancelled = new Set<string>();
/** Stops work in the middle of a file when its run is cancelled (Keynote or PowerPoint saving one). */
const stoppers = new Map<string, AbortController>();
const post = (message: FromWorker) => {
  port.postMessage(message);
};
/**
 * The main process's writes waiting for the import to give way (Session 16), by request; and
 * whether the import is going through its files (then it gives way only between them).
 */
const wayWanted = new Set<string>();
let inLoop = false;
let goOn: ((id: string) => void) | null = null;
/** At most this long without the main process's 'go-on' before the import carries on anyway. */
const GIVE_WAY_MAX_MS = 2000;
const way = {
  wanted: () => wayWanted.size > 0,
  loop: (on: boolean) => {
    inLoop = on;
    // Done with the files: whatever still waits may go at once.
    if (!on) {
      for (const id of wayWanted) post({ type: 'gave-way', id, waiting: false });
      wayWanted.clear();
    }
  },
  give: async () => {
    // Every write waiting now goes, then the import carries on when the last says so.
    const ids = [...wayWanted];
    wayWanted.clear();
    const left = new Set(ids);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(done, GIVE_WAY_MAX_MS);
      function done() {
        clearTimeout(timer);
        goOn = null;
        resolve();
      }
      // Each write that was let in says when it is done.
      goOn = (id) => {
        left.delete(id);
        if (left.size === 0) done();
      };
      for (const id of ids) post({ type: 'gave-way', id, waiting: true });
    });
  },
};

/** The main process's answers on whether the stream is on air or recording (Session 54, C2), by request. */
const airing = new Map<string, (onAir: boolean) => void>();
const onAir = (): Promise<boolean> =>
  new Promise((resolve) => {
    const requestId = randomUUID();
    airing.set(requestId, resolve);
    post({ type: 'ask-on-air', requestId });
  });

/** PDFs the main process is drawing for this import (Session 15), by request. */
const drawing = new Map<string, (result: PicturesResult) => void>();
const drawPdf = (pdf: string, outDir: string, readPageText?: boolean): Promise<PicturesResult> =>
  new Promise((resolve) => {
    const requestId = randomUUID();
    drawing.set(requestId, resolve);
    post({ type: 'draw-pdf', requestId, pdf, outDir, readPageText });
  });
/** A deck's slides drawn by macOS's Quick Look in the main process (alpha.28); answered as 'drawn' too. */
const quickLookPictures = (file: string, outDir: string): Promise<PicturesResult> =>
  new Promise((resolve) => {
    const requestId = randomUUID();
    drawing.set(requestId, resolve);
    post({ type: 'quicklook', requestId, file, outDir });
  });

/** The main process's answers on whether files may be read several at once, by request. */
const widening = new Map<string, (wide: boolean) => void>();
const wide = (): Promise<boolean> =>
  new Promise((resolve) => {
    const requestId = randomUUID();
    widening.set(requestId, resolve);
    post({ type: 'ask-wide', requestId });
  });

const displayPreparing = new Map<string, (result: DisplayResult) => void>();
const prepareDisplay = (candidate: DisplayCandidate): Promise<DisplayResult> =>
  new Promise((resolve) => {
    const requestId = randomUUID();
    displayPreparing.set(requestId, resolve);
    post({ type: 'prepare-display', requestId, candidate });
  });

function openLibrary(file: string, expected: number): Db {
  const db = new Database(file);
  try {
    db.pragma('busy_timeout = 5000');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = NORMAL');
    // The main process writes to the same file: transactions take the write lock as they begin.
    beginImmediately(db);
    const version = schemaVersion(db);
    if (version !== expected) {
      throw new Error(`The library is at schema ${version}, but this import expects ${expected}.`);
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

async function start(message: StartMessage): Promise<void> {
  let db: Db | null = null;
  let result: FromWorker;
  try {
    db = openLibrary(message.dbFile, message.schemaVersion);
    const inside = message.userDataDir + sep;
    // Every video and sound read with the bundled FFmpeg, where it is there (Session 50).
    const ffmpeg = message.ffmpeg ?? null;
    const recoveredMediaIds = new Set<string>();
    const stopper = new AbortController();
    stoppers.set(message.runId, stopper);
    if (cancelled.has(message.runId)) stopper.abort();
    const common = {
      db,
      media: new MediaStore(db, {
        dir: message.mediaDir,
        prepareDisplay,
        ...(ffmpeg ? { readInfo: (file: string) => readInfo(ffmpeg, file) } : {}),
        // Where this computer cannot play HEVC, it is converted by itself too (Session 51); so is a kind of it this
        // computer cannot play (Session 60, x36: Main 10, or 4:2:2, 4:4:4 and 12-bit, as Chromium said).
        playsHevc: message.playsHevc ?? null,
        hevcKinds: message.hevcKinds ?? null,
        // Something up may be reading the same drive: it has half of the time (alpha.33).
        pace: async (tookMs) => {
          if (!(await wide())) await new Promise((resolve) => setTimeout(resolve, Math.min(tookMs, 1000)));
        },
      }),
      runId: message.runId,
      skipDir: (dir: string) => dir === message.userDataDir || dir.startsWith(inside),
      onProgress: (progress: ImportProgress) => {
        post({ type: 'progress', progress });
      },
      isCancelled: () => cancelled.has(message.runId),
      signal: stopper.signal,
      onRecovered: (ids: string[]) => {
        for (const id of ids) recoveredMediaIds.add(id);
      },
    };
    const timings = { scan: 0, read: 0, lookup: 0, parse: 0, write: 0, commit: 0, media: 0, total: 0 };
    const run =
      message.job === 'relink'
        ? await runRelink({
            ...common,
            folder: message.paths[0] ?? '',
            mediaIds: message.mediaIds,
            // A merged item's points (Session 55, Q20): what is up playing it moves to them.
            onMarked: (mediaIds) => {
              post({ type: 'marked', runId: message.runId, mediaIds });
            },
          })
        : await runImport({
            ...common,
            paths: message.paths,
            options: message.options,
            timings,
            drawPdf,
            way,
            log: (line) => {
              post({ type: 'log', level: 'info', message: line });
            },
            refocus: () => {
              post({ type: 'refocus' });
            },
            appStarted: (pid, app) => {
              post({ type: 'app-started', pid, app });
            },
            appEnded: (pid) => {
              post({ type: 'app-ended', pid });
            },
            // On Windows at normal priority while it holds the library's write lock (Session 58, lock-priority.ts).
            ...lockHold(),
            converters: message.converters ?? true,
            // A .ppt or a .key on a Mac by Quick Look (alpha.28); not where tests play a computer with no app for decks.
            ...((message.converters ?? true) === true ? { quickLookPictures } : {}),
            // A deck with its animations (Session 54, C2): FFmpeg cuts its movie, never while on air.
            baker: message.baker ?? true,
            // The copies a PowerPoint import puts in PowerPoint for Mac's folder, in Drashti's own record (Session 56).
            officeCopies: new OfficeCopies(officeCopiesFile(message.userDataDir)),
            // Tests only (the timing check, Session 56).
            standInLines: message.standInLines ?? null,
            deckApps: message.deckApps ?? null,
            standInHold: message.standInHold ?? null,
            ffmpeg,
            onAir,
            wide,
            ...(message.coming?.length ? { coming: message.coming } : {}),
            ...(message.askedAt === undefined ? {} : { askedAt: message.askedAt }),
            ...(message.options.automatic
              ? {
                  onCame: () => {
                    post({ type: 'came', runId: message.runId });
                  },
                }
              : {}),
            onWrote: (wrote) => {
              post({ type: 'wrote', runId: message.runId, ...wrote });
            },
            onMarked: (mediaIds) => {
              post({ type: 'marked', runId: message.runId, mediaIds });
            },
          });
    result = {
      type: 'finished',
      run,
      ...(message.job === 'import' ? { timings } : {}),
      // What no 'wrote' has said yet (F6, alpha.27): a file others show brought back or read anew after the last write.
      shownChanged: common.media.takeShownChanged(),
      ...(recoveredMediaIds.size > 0 ? { recoveredMediaIds: [...recoveredMediaIds] } : {}),
    };
  } catch (error) {
    // What the system or SQLite said is for the log, never for the operator or a phone (alpha.31).
    const words = unsavedWords(error, message.dbFile) ?? fileProblem(error, 'own');
    post({ type: 'log', level: 'warn', message: `Import ${message.runId}: ${forLog(error)}` });
    try {
      if (db) new ImportRepo(db).failRun(message.runId, message.paths, words);
    } catch {
      // The main process marks the run failed when this process stops.
    }
    result = { type: 'failed', runId: message.runId, message: words };
  } finally {
    stoppers.delete(message.runId);
    db?.close();
  }
  // The result is the last message. The main process says 'end' once it has it: exiting here could reach the main
  // process before the message does.
  post(result);
}

async function exportKirtans(message: ExportKirtansMessage): Promise<void> {
  let db: Db | null = null;
  const stopper = new AbortController();
  stoppers.set(message.requestId, stopper);
  if (cancelled.has(message.requestId)) stopper.abort();
  let result: Extract<FromWorker, { type: 'exported-kirtans' }>;
  try {
    db = openLibrary(message.dbFile, message.schemaVersion);
    const manifest = await exportKirtanBundle({
      db,
      mediaDir: message.mediaDir,
      presentationIds: message.presentationIds,
      output: message.output,
      includeMedia: message.includeMedia,
      signal: stopper.signal,
      onAir,
    });
    result = {
      type: 'exported-kirtans',
      requestId: message.requestId,
      result: {
        ok: true,
        file: message.output,
        kirtans: manifest.kirtans.length,
        media: manifest.media.filter((m) => m.entry !== null).length,
      },
    };
  } catch (error) {
    result = {
      type: 'exported-kirtans',
      requestId: message.requestId,
      result: {
        ok: false,
        message: stopper.signal.aborted
          ? 'Bundle export cancelled.'
          : error instanceof Error
            ? error.message
            : 'The bundle could not be saved.',
      },
    };
  } finally {
    stoppers.delete(message.requestId);
    db?.close();
  }
  post(result);
}

port.on('message', (event) => {
  const message = event.data as ToWorker;
  if (message.type === 'read-captions') {
    void readCaptionFile(message.file).then((result) =>
      post({ type: 'read-captions', requestId: message.requestId, result }),
    );
  } else if (message.type === 'export-kirtans') {
    void exportKirtans(message);
  } else if (message.type === 'end') {
    process.exit(0);
  } else if (message.type === 'cancel') {
    cancelled.add(message.runId);
    stoppers.get(message.runId)?.abort();
  } else if (message.type === 'give-way') {
    // Going through the files: between this file and the next (where a group may be open, or about
    // to be). Otherwise (scanning first, or done) the main process may write at once.
    if (inLoop) wayWanted.add(message.id);
    else post({ type: 'gave-way', id: message.id, waiting: false });
  } else if (message.type === 'go-on') {
    // A write that went ahead before the import gave way needs it no more.
    wayWanted.delete(message.id);
    goOn?.(message.id);
  } else if (message.type === 'on-air') {
    airing.get(message.requestId)?.(message.onAir);
    airing.delete(message.requestId);
  } else if (message.type === 'wide') {
    widening.get(message.requestId)?.(message.wide);
    widening.delete(message.requestId);
  } else if (message.type === 'display-prepared') {
    displayPreparing.get(message.requestId)?.(message.result);
    displayPreparing.delete(message.requestId);
  } else if (message.type === 'drawn') {
    drawing.get(message.requestId)?.(message.result);
    drawing.delete(message.requestId);
  } else void start(message);
});
