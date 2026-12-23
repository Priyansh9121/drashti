import Database from 'better-sqlite3';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import {
  originalRelative,
  verifiedOriginal,
  type OriginalDescriptor,
  type OriginalReadGuard,
} from '../import/originals-store';
import {
  freshOriginalSet,
  heldOriginals,
  namedOriginals,
  originalRoot,
  type LeftOutOriginal,
} from '../library/original-backup';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { SCHEDULED_FOLDER } from '../../shared/backups';
import { fileStamp } from '../../shared/format';
import { filesIn, LIBRARY_FILE, MANIFEST, MEDIA, NOTE, readManifest, readNote } from '../library/backup';

/*
 * A scheduled backup (shared/backups.ts), as the backup worker makes it, in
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

export class BackupStopped extends Error {
  constructor(
    readonly code: 'no-room' | 'cancelled' | 'no-folder' | 'damaged' | 'bad-copy',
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

export interface PooledResult {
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
   * Removing older ones stopped (a file held, a drive taken out): its error code only, never a path. The backup itself
   * is done; the next backup's prune removes the rest (gatekeeper27 L10).
   */
  pruneError?: string;
  /** Only a search index of the library is damaged: all that matters is in the backup, and Drashti builds it again. */
  searchDamaged?: boolean;
  /** Required originals missing or damaged in the library, so left out of this backup (alpha.15). */
  originalsLeftOut?: LeftOutOriginal[];
}

/** A media file's path in a backup's list: with forward slashes on every system. */
const listed = (path: string) => path.split(sep).join('/');

const errorCode = (error: unknown): string | undefined =>
  error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined;

/** A folder in `parent` that does not exist yet: "name", else "name (2)"... */
function freshFolder(parent: string, name: string): string {
  let folder = join(parent, name);
  for (let n = 2; existsSync(folder); n++) folder = join(parent, `${name} (${String(n)})`);
  return folder;
}

async function sizeOf(file: string): Promise<number | null> {
  try {
    return (await stat(file)).size;
  } catch {
    return null;
  }
}

/**
 * SQLite's quick check of every page of a library file (60 ms for 56 MB, in the worker). It looks at the search indexes
 * (FTS5) last, so a word against one of them means that all the rest is whole. A file that cannot be read at all (a
 * drive that fails, a file held) is thrown on: that is no damage of the library.
 */
function checkPages(file: string): 'whole' | 'search' | 'damaged' {
  const db = new Database(file, { fileMustExist: true });
  try {
    const said = String(db.pragma('quick_check(1)', { simple: true }));
    return said === 'ok' ? 'whole' : /fts5/iu.test(said) ? 'search' : 'damaged';
  } catch (error) {
    if (/^SQLITE_(?:CORRUPT|NOTADB)/u.test(errorCode(error) ?? '')) return 'damaged';
    throw error;
  } finally {
    db.close();
  }
}

/** A backup's words for a library that is itself damaged. */
export const LIBRARY_DAMAGED =
  'The library file is damaged, so nothing was backed up and the older backups were kept: ask the admin to put back the last one (the admin’s guide, section 5, “When the library cannot be opened”).';

/** A backup's copy of the library read back: whole (or all but a search index), else stopped with the words for it. */
export function checkCopy(copy: string, library: string): 'whole' | 'search' {
  const pages = checkPages(copy);
  if (pages !== 'damaged') return pages;
  if (checkPages(library) === 'damaged') throw new BackupStopped('damaged', LIBRARY_DAMAGED);
  // The backup drive's fault, not the library's: never words that send anybody back to an older library.
  throw new BackupStopped(
    'bad-copy',
    'The copy on the backup drive could not be read back, so it was not kept. The library itself is whole. Back up again; if it happens again, choose another drive.',
  );
}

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
  const folder = freshFolder(scheduled, `Drashti backup ${fileStamp(options.now)}`);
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
    const pages = checkCopy(join(folder, LIBRARY_FILE), options.dbFile);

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
    hooks.progress(0, total);
    for (const f of toCopy) {
      await hooks.gate();
      stop();
      const source = sources.get(f.path) ?? join(options.mediaDir ?? '', f.path);
      const target = join(pool, f.path);
      await mkdir(dirname(target), { recursive: true });
      try {
        await pipeline(
          createReadStream(source, { highWaterMark: 256 * 1024 }),
          new Transform({
            transform(chunk: Buffer, _encoding, next) {
              void (async () => {
                await hooks.gate();
                if (hooks.cancelled()) {
                  next(new BackupStopped('cancelled', 'The backup was stopped.'));
                  return;
                }
                await hooks.throttle(chunk.length);
                done += chunk.length;
                hooks.progress(done, total);
                next(null, chunk);
              })();
            },
          }),
          createWriteStream(`${target}${PART}`),
        );
        await rename(`${target}${PART}`, target);
        copied++;
      } catch (error) {
        await rm(`${target}${PART}`, { force: true });
        // Gone since the folder was read (a file replaced): it is not part of this backup.
        if (errorCode(error) === 'ENOENT' && !existsSync(source)) continue;
        throw error;
      }
    }
    if (held)
      for (const original of held.files)
        if (!(await verifiedOriginal(pool, original, checksumGuard)))
          throw new Error('A required original was not copied whole into the backup pool.');
    stop();
    // The files this backup needs: every media file that is now in the shared folder.
    const files: string[] = [];
    for (const f of media) if (existsSync(join(pool, f.path))) files.push(listed(f.path));
    for (const path of carried) files.push(listed(path));
    await writeFile(join(folder, MANIFEST), `${JSON.stringify({ files })}\n`);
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
        },
        null,
        2,
      )}\n`,
    );
    stop();
    finished = true;
    // Done: what is left is tidying. Stopped, the run says so by its code and the next backup's prune removes the
    // rest (gatekeeper27 L10, the lead's yes: no new words).
    let pruned: { removed: number; poolRemoved: number; pruneError?: string };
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
      ...(pages === 'search' ? { searchDamaged: true } : {}),
      ...(leftOut.length ? { originalsLeftOut: leftOut } : {}),
    };
  } catch (error) {
    // Nothing half-done is left to be taken for a backup (the shared files copied whole stay). A finished one is never
    // removed here (pairsafe27 PS4): the older ones may be gone already. Nothing after its note throws now (L10, above);
    // this keeps it so for any step added there.
    if (!finished) await rm(folder, { recursive: true, force: true });
    throw error;
  }
}

/**
 * Keep the newest `keep` finished scheduled backups in `scheduled` (and the
 * one just made); remove older ones and unfinished ones Drashti made, then
 * every shared media file no kept backup lists. Anything without Drashti's
 * marker is left alone.
 */
export async function prune(
  scheduled: string,
  keep: number,
  current: string,
): Promise<{ removed: number; poolRemoved: number }> {
  const finished: { dir: string; at: string }[] = [];
  let removed = 0;
  for (const entry of await readdir(scheduled, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === MEDIA) continue;
    const dir = join(scheduled, entry.name);
    if (!existsSync(join(dir, MARKER))) continue;
    const note = readNote(dir);
    if (note?.scheduled) finished.push({ dir, at: note.createdAt });
    else if (dir !== current) {
      // Cut short (Drashti stopped mid-backup): never a backup to restore.
      await rm(dir, { recursive: true, force: true });
      removed++;
    }
  }
  // One dated after the backup just made was made while the clock stood wrong (alpha.31): it goes before all the others,
  // or the next years' backups would each be thrown away for it.
  const made = finished.find((b) => b.dir === current)?.at ?? '';
  const age = (at: string) => (made !== '' && at > made ? 1 : 0);
  finished.sort((a, b) => age(a.at) - age(b.at) || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const kept = finished.filter((b, i) => i < keep || b.dir === current);
  for (const b of finished)
    if (!kept.includes(b)) {
      await rm(b.dir, { recursive: true, force: true });
      removed++;
    }
  // Shared media no kept backup lists. If any kept backup's list cannot be read, nothing goes.
  const needed = new Set<string>();
  for (const b of kept) {
    const files = readManifest(b.dir);
    if (files === null) return { removed, poolRemoved: 0 };
    for (const f of files) needed.add(f);
  }
  let poolRemoved = 0;
  const pool = join(scheduled, MEDIA);
  for (const f of await filesIn(pool))
    if (!needed.has(listed(f.path))) {
      await rm(join(pool, f.path), { force: true });
      poolRemoved++;
    }
  return { removed, poolRemoved };
}
