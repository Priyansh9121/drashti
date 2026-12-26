import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { lstat, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';
import {
  originalRelative,
  verifiedOriginal,
  type OriginalDescriptor,
  type OriginalReadGuard,
} from '../import/media/originals-store';
import {
  freshOriginalSet,
  heldOriginals,
  namedOriginals,
  originalRoot,
  type LeftOutOriginal,
} from '../library/media/original-backup';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { type LeftOut, SCHEDULED_FOLDER } from '../../shared/library/backups';
import { fileStamp } from '../../shared/words/format';
import {
  bytesIn,
  cutShort,
  filesIn,
  FileUnread,
  freshFolder,
  LIBRARY_FILE,
  MANIFEST,
  MEDIA,
  mediaNames,
  mediaRows,
  NOTE,
  noteNow,
  readManifest,
} from '../library/backup/backup';
import { type Pages, readPages } from '../library/pdf/pages';
import { folderEntries } from '../files/folder-entries';
import { renameWhenLetGo } from '../files/state-file';
import { errorCode } from '../plain-errors';

/*
 * A scheduled backup (shared/library/backups.ts), as the backup worker makes it, in
 * the folder an admin chose:
 *
 *   Drashti scheduled backups/
 *     Media/                            shared: each file once, named by its hash
 *     Drashti backup 2026-10-06 23-00/  drashti.sqlite, media.json, backup.json
 *
 * The library is copied with SQLite's online backup; the media files the
 * shared folder does not have yet are copied into it (each to a temporary
 * name first, so a file cut short is never taken for a whole one); the
 * backup lists the files it needs (media.json), and its note (backup.json)
 * is written last. Then only the newest `keep` scheduled backups stay:
 * older ones Drashti made there go, and so does any shared media file that
 * no kept backup lists. Folders Drashti did not make are never touched.
 */

/** Written first into a scheduled backup's folder: only folders with it are ever removed. */
export const MARKER = '.drashti-scheduled';
const PART = '.part';
/** How a scheduled backup's folder is named, before its date. */
const NAMED = 'Drashti backup ';

export class BackupStopped extends Error {
  constructor(
    /** 'no-room', 'cancelled', 'no-folder', 'damaged', 'bad-copy', or the code of what the worker met. */
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface PooledOptions {
  /** The library file, opened here on a connection of its own. */
  dbFile: string;
  /** The media folder to copy from, or null for the library only. */
  mediaDir: string | null;
  /** The folder the admin chose. */
  root: string;
  keep: number;
  app: string;
  schema: number;
  now: Date;
  /** Free space to leave on that disk (2 GB on the library's own disk). */
  reserveBytes: number;
}

export interface PooledHooks {
  /** Waits while the backup must (the stream on air); resolves when it may go on. */
  gate(): Promise<void>;
  /** Each chunk copied: waits as long as keeping to the speed limit takes. */
  throttle(bytes: number): Promise<void>;
  progress(done: number, total: number): void;
  cancelled(): boolean;
  freeBytes(path: string): number;
}

export interface PooledResult extends LeftOut {
  /** The new backup's folder name. */
  folder: string;
  /** Media files copied this time, and how many the backup lists. */
  copied: number;
  files: number;
  bytesCopied: number;
  /** Older scheduled backups removed, and shared media files no kept backup needed. */
  removed: number;
  poolRemoved: number;
  /**
   * An older one could not be removed (a file held, a drive taken out): its error code only, never a path. The backup
   * itself is done; the next backup's prune tries again (gatekeeper27 L10).
   */
  pruneError?: string;
  /** An older backup that could not be read, by its folder's name: until it can be, no shared media file is removed. */
  unreadBackup?: string;
  /** Only a search index of the library is damaged: all that matters is in the backup, and Drashti builds it again. */
  indexesDamaged?: boolean;
  /** Required originals missing or damaged in the library, so left out of this backup (alpha.15). */
  originalsLeftOut?: LeftOutOriginal[];
}

/** A media file's path in a backup's list: with forward slashes on every system. */
const listed = (path: string) => path.split(sep).join('/');
/** The SHA-256 that a media file is stored by (MediaStore.storedPath). */
const STORED = /^[0-9a-f]{2}\/([0-9a-f]{64})(?:\.[^/]+)?$/u;

async function sizeOf(file: string): Promise<number | null> {
  try {
    return (await stat(file)).size;
  } catch {
    return null;
  }
}

/** A backup's words for a library that is itself damaged. */
export const LIBRARY_DAMAGED =
  'The library file is damaged, so nothing was backed up and the older backups were kept: ask the admin to put back the last one (the admin’s guide, section 5, “When the library cannot be opened”).';

/** Why a backup whose copy of the library is damaged is not kept, by how the library itself reads. */
export const copyDamaged = (library: Pages): BackupStopped =>
  library === 'damaged'
    ? new BackupStopped('damaged', LIBRARY_DAMAGED)
    : // The backup drive's fault, not the library's: never words that send anybody back to an older library.
      new BackupStopped(
        'bad-copy',
        'The copy on the backup drive could not be read back, so it was not kept. The library itself is whole. Back up again; if it happens again, choose another drive.',
      );

/** Back up into the scheduled folder, then keep only the newest `keep`. */
export async function pooledBackup(options: PooledOptions, hooks: PooledHooks): Promise<PooledResult> {
  const stop = () => {
    if (hooks.cancelled()) throw new BackupStopped('cancelled', 'The backup was stopped.');
  };
  const checksumGuard: OriginalReadGuard = async (bytes) => {
    stop();
    await hooks.gate();
    stop();
    if (bytes > 0) await hooks.throttle(bytes);
    stop();
  };
  if (!existsSync(options.root))
    throw new BackupStopped('no-folder', 'The backup folder is not there (is the drive connected?).');
  const scheduled = join(options.root, SCHEDULED_FOLDER);
  const pool = join(scheduled, MEDIA);
  await mkdir(pool, { recursive: true });
  const folder = freshFolder(scheduled, `${NAMED}${fileStamp(options.now)}`);
  await mkdir(folder);
  await writeFile(join(folder, MARKER), `${JSON.stringify({ createdAt: options.now.toISOString() })}\n`);
  /** Its note is written: a finished backup, the newest copy of the library, never removed below (pairsafe27 PS4). */
  let finished = false;
  try {
    const libraryBytes = (await sizeOf(options.dbFile)) ?? 0;
    if (libraryBytes > hooks.freeBytes(scheduled) - options.reserveBytes)
      throw new BackupStopped('no-room', 'There is not enough room for the library backup.');

    // The library, whole, while the show goes on.
    await hooks.gate();
    stop();
    const db = new Database(options.dbFile, { fileMustExist: true });
    try {
      db.pragma('busy_timeout = 5000');
      await db.backup(join(folder, LIBRARY_FILE));
    } finally {
      db.close();
    }

    // Page for page, the copy holds whatever harm a failing disk did to the library: made and pruned as ever, such copies
    // pushed out every good one before anybody saw a word (alpha.31).
    const pages = readPages(join(folder, LIBRARY_FILE));
    if (pages === 'damaged') throw copyDamaged(readPages(options.dbFile));

    // Enumerate after the snapshot: the gate may have let a complete import commit before it.
    const originals = freshOriginalSet(join(folder, LIBRARY_FILE));
    const originalMedia = originalRoot(options.dbFile, options.mediaDir);
    let media = options.mediaDir && existsSync(options.mediaDir) ? await filesIn(options.mediaDir) : [];
    const sources = new Map(media.map((file) => [file.path, join(options.mediaDir ?? '', file.path)]));
    const missing: OriginalDescriptor[] = [];
    /** Pool copies of originals that are damaged: the library's whole one is copied over each. */
    const recopy = new Set<string>();
    /** Originals lost from the library whose pool copy is whole: listed again, nothing copied (alpha.15). */
    const carried: string[] = [];
    if (originals) {
      if (!originalMedia) throw new Error('The required original folder is unavailable.');
      for (const original of originals.files) {
        const path = originalRelative(original);
        const source = await verifiedOriginal(originalMedia, original, checksumGuard);
        const inPool = existsSync(join(pool, path));
        const poolWhole = inPool && (await verifiedOriginal(pool, original, checksumGuard)) !== null;
        if (!source) {
          // Missing or damaged in the library (alpha.15): its damaged bytes are never copied as if they were the
          // original. A whole copy an earlier backup put in the pool goes on being listed, so the backup is
          // complete and pruning never takes the last copy; with none, it is left out, and the library and
          // every other file still go.
          media = media.filter((file) => file.path !== path);
          sources.delete(path);
          if (poolWhole) carried.push(path);
          else missing.push(original);
          continue;
        }
        // A damaged copy already in the pool is not used.
        if (inPool && !poolWhole) recopy.add(path);
        sources.set(path, source);
        if (!media.some((file) => file.path === path)) media.push({ path, bytes: original.bytes });
      }
    }
    const held = originals && missing.length ? heldOriginals(originals, missing) : originals;
    const leftOut = namedOriginals(join(folder, LIBRARY_FILE), missing);
    const copy = new Database(join(folder, LIBRARY_FILE), { readonly: true, fileMustExist: true });
    let rows: ReturnType<typeof mediaRows>;
    try {
      // Without its answer the last copy of a file gone from here would be pruned: this backup stops instead.
      rows = mediaRows(copy);
    } finally {
      copy.close();
    }
    const short = cutShort(rows, media);
    const toCopy: { path: string; bytes: number }[] = [];
    for (const file of media)
      if (recopy.has(file.path) || (await sizeOf(join(pool, file.path))) !== file.bytes) toCopy.push(file);
    const total = toCopy.reduce((sum, file) => sum + file.bytes, 0);
    if (total > hooks.freeBytes(scheduled) - options.reserveBytes)
      throw new BackupStopped(
        'no-room',
        'There is not enough room on the backup drive (Drashti keeps free space there too).',
      );

    // The media, one file at a time, at the speed allowed.
    let done = 0;
    let copied = 0;
    const unread: string[] = [];
    const kept: string[] = [];
    hooks.progress(0, total);
    for (const f of toCopy) {
      await hooks.gate();
      stop();
      const source = sources.get(f.path) ?? join(options.mediaDir ?? '', f.path);
      const target = join(pool, f.path);
      await mkdir(dirname(target), { recursive: true });
      // A copy of another size is there, or cannot be looked at.
      const there = await stat(target).then(
        () => true,
        (error: unknown) => errorCode(error) !== 'ENOENT',
      );
      const stored = there ? STORED.exec(listed(f.path))?.[1] : undefined;
      // One whose name is no hash (a cut Trim made), cut short here: its size says so.
      if (there && !stored && short.includes(f.path)) {
        kept.push(f.path);
        continue;
      }
      const hash = createHash('sha256');
      try {
        await pipeline(
          bytesIn(source, 256 * 1024),
          new Transform({
            transform(chunk: Buffer, _encoding, next) {
              void (async () => {
                await hooks.gate();
                if (hooks.cancelled()) {
                  next(new BackupStopped('cancelled', 'The backup was stopped.'));
                  return;
                }
                await hooks.throttle(chunk.length);
                if (stored) hash.update(chunk);
                done += chunk.length;
                hooks.progress(done, total);
                next(null, chunk);
              })();
            },
          }),
          createWriteStream(`${target}${PART}`),
        );
        // Cut short on this computer (alpha.31): never in the place of the whole one that every older backup uses too.
        if (stored && hash.digest('hex') !== stored) throw new FileUnread('A media file is damaged.');
        await renameWhenLetGo(`${target}${PART}`, target);
        copied++;
      } catch (error) {
        // Held, it goes with the next backup's prune: what stopped this one is what is told.
        await rm(`${target}${PART}`, { force: true }).catch(() => undefined);
        // Gone since the folder was read (a file replaced): it is not part of this backup.
        if (errorCode(error) === 'ENOENT' && !existsSync(source)) continue;
        // It stopped every backup, night after night (alpha.31): the others go, and it is told.
        if (!(error instanceof FileUnread)) throw error;
        (there ? kept : unread).push(f.path);
      }
    }
    if (held)
      for (const original of held.files)
        if (!(await verifiedOriginal(pool, original, checksumGuard)))
          throw new Error('A required original was not copied whole into the backup pool.');
    stop();
    // The files this backup needs: every media file that is now in the shared folder.
    const files: string[] = [];
    for (const f of media)
      if (kept.includes(f.path) || existsSync(join(pool, f.path))) files.push(listed(f.path));
    for (const path of carried) files.push(listed(path));
    // Gone from this computer though the library still has it (alpha.31): the shared copy may be the last one.
    const here = new Set(files);
    const gone: string[] = [];
    if (options.mediaDir !== null)
      for (const { path, used } of rows.values())
        if (
          used &&
          !here.has(path) &&
          !existsSync(join(options.mediaDir, path)) &&
          existsSync(join(pool, path))
        )
          gone.push(path);
    const cut = short.filter((path) => here.has(listed(path)) && !kept.includes(path));
    files.push(...gone);
    // The shared one is itself of another size than the library says: nothing whole was kept.
    for (const path of [...kept, ...gone]) {
      const bytes = await sizeOf(join(pool, path));
      if (bytes !== null) cut.push(...cutShort(rows, [{ path, bytes }]));
    }
    const whole = (path: string) => !cut.includes(path);
    const mediaUnread = mediaNames(rows, unread);
    const mediaKept = mediaNames(rows, kept.filter(whole));
    const mediaGone = mediaNames(rows, gone.filter(whole));
    const mediaDamaged = mediaNames(rows, cut);
    // Both on the disk itself before the older backups go: a stick pulled out then would leave neither.
    await writeFile(join(folder, MANIFEST), `${JSON.stringify({ files })}\n`, { flush: true });
    stop();
    // Written last: a folder without it is a backup that did not finish.
    await writeFile(
      join(folder, NOTE),
      `${JSON.stringify(
        {
          app: options.app,
          schema: options.schema,
          createdAt: options.now.toISOString(),
          media: options.mediaDir !== null,
          scheduled: true,
          ...(options.mediaDir !== null || held ? { mediaPool: `../${MEDIA}` } : {}),
          ...(held ? { originals: held } : {}),
          ...(leftOut.length ? { originalsLeftOut: leftOut } : {}),
          ...(mediaUnread.length ? { mediaUnread } : {}),
        },
        null,
        2,
      )}\n`,
      { flush: true },
    );
    stop();
    finished = true;
    // Done: what is left is tidying. What it could not remove, the run says by its code, and the next backup's prune
    // tries again (gatekeeper27 L10, the lead's yes: no new words).
    let pruned: Awaited<ReturnType<typeof prune>>;
    try {
      pruned = await prune(scheduled, options.keep, folder);
    } catch (error) {
      pruned = { removed: 0, poolRemoved: 0, pruneError: errorCode(error) ?? 'error' };
    }
    return {
      folder: folder.slice(scheduled.length + 1),
      copied,
      files: files.length,
      bytesCopied: done,
      ...pruned,
      ...(pages === 'indexes' ? { indexesDamaged: true } : {}),
      ...(leftOut.length ? { originalsLeftOut: leftOut } : {}),
      ...(mediaUnread.length ? { mediaUnread } : {}),
      ...(mediaKept.length ? { mediaKept } : {}),
      ...(mediaGone.length ? { mediaGone } : {}),
      ...(mediaDamaged.length ? { mediaDamaged } : {}),
    };
  } catch (error) {
    // Nothing half-done is left to be taken for a backup (the shared files copied whole stay). A finished one is never
    // removed here (pairsafe27 PS4): the older ones may be gone already. Nothing after its note throws now (L10, above);
    // this keeps it so for any step added there.
    // One held (Windows) goes with the next backup's prune: what stopped this one is what is told.
    if (!finished) await removeBackup(folder).catch(() => undefined);
    throw error;
  }
}

/**
 * Take a backup Drashti made away, one file after the other: its note first, so what is left of it is never taken for a
 * whole one, and its marker last. A folder without the marker is never looked at again: all at once, one file held
 * (Windows) or a stick pulled out left a copy of the library there for good (alpha.31).
 */
async function removeBackup(dir: string): Promise<void> {
  const names = (await readdir(dir)).filter((name) => name !== MARKER);
  names.sort((a, b) => Number(b === NOTE) - Number(a === NOTE));
  try {
    for (const name of names) await rm(join(dir, name), { recursive: true, force: true });
    await rm(dir, { recursive: true, force: true });
  } catch (error) {
    // The folder itself held: its marker is gone already, and is written again.
    await writeFile(join(dir, MARKER), '').catch(() => undefined);
    throw error;
  }
}

/**
 * Keep the newest `keep` finished scheduled backups in `scheduled` (and the
 * one just made); remove older ones and unfinished ones Drashti made, then
 * every shared media file no kept backup lists. Anything without Drashti's
 * marker is left alone. One that cannot be removed keeps none of the others
 * (alpha.31: every later backup stopped at it, until the drive was full). One
 * whose note or marker cannot be read now may be whole: it stays, and so
 * does all of the shared media, until a backup that can read it.
 */
export async function prune(
  scheduled: string,
  keep: number,
  current: string,
): Promise<Pick<PooledResult, 'removed' | 'poolRemoved' | 'pruneError' | 'unreadBackup'>> {
  const finished: { dir: string; at: string }[] = [];
  let removed = 0;
  /** What could not be read now: any of it, and no shared media file is removed. */
  const unread: string[] = [];
  let pruneError: string | undefined;
  const gone = async (removal: Promise<void>): Promise<boolean> => {
    try {
      await removal;
      return true;
    } catch (error) {
      pruneError ??= errorCode(error) ?? 'error';
      return false;
    }
  };
  for (const entry of await folderEntries(scheduled)) {
    const dir = join(scheduled, entry.name);
    // One that OneDrive keeps, still called a link as it cannot be looked at now (folderEntries), may be a whole backup.
    if (entry.isSymbolicLink() && !(await lstat(dir).catch(() => null))?.isSymbolicLink())
      unread.push(entry.name);
    if (!entry.isDirectory() || entry.name === MEDIA) continue;
    const marker = await stat(join(dir, MARKER)).catch((error: unknown) => errorCode(error) ?? 'error');
    if (marker === 'ENOENT') continue;
    if (typeof marker === 'string') {
      unread.push(entry.name);
      continue;
    }
    const note = noteNow(dir);
    if (note === 'unread') unread.push(entry.name);
    else if (note?.scheduled) finished.push({ dir, at: note.createdAt });
    // Cut short (Drashti stopped mid-backup): never a backup to restore.
    else if (dir !== current && (await gone(removeBackup(dir)))) removed++;
  }
  // One dated after the backup just made was made while the clock stood wrong (alpha.31): it goes before all the others,
  // or the next years' backups would each be thrown away for it.
  const made = finished.find((b) => b.dir === current)?.at ?? '';
  const age = (at: string) => (made !== '' && at > made ? 1 : 0);
  finished.sort((a, b) => age(a.at) - age(b.at) || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const kept = finished.filter((b, i) => i < keep || b.dir === current);
  for (const b of finished)
    if (!kept.includes(b)) {
      if (await gone(removeBackup(b.dir))) removed++;
      // Its note refused, so all of it is still there: a whole backup, it keeps its media.
      else if (noteNow(b.dir)) kept.push(b);
    }
  // Shared media no kept backup lists. If any kept backup's list cannot be read, nothing goes.
  const needed = new Set<string>();
  for (const b of kept) {
    const files = readManifest(b.dir);
    if (files === null) unread.push(basename(b.dir));
    for (const f of files ?? []) needed.add(f);
  }
  if (unread.length) {
    // Only an older backup is named: not the one just made (a scanner may hold it), the shared media or a stranger's folder.
    const unreadBackup = unread.find((name) => name.startsWith(NAMED) && name !== basename(current));
    return {
      removed,
      poolRemoved: 0,
      pruneError: pruneError ?? 'unread',
      ...(unreadBackup ? { unreadBackup } : {}),
    };
  }
  let poolRemoved = 0;
  const pool = join(scheduled, MEDIA);
  for (const f of await filesIn(pool))
    if (!needed.has(listed(f.path)) && (await gone(rm(join(pool, f.path), { force: true })))) poolRemoved++;
  return { removed, poolRemoved, ...(pruneError ? { pruneError } : {}) };
}
