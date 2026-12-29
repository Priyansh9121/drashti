import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants,
  copyFileSync,
  cpSync,
  createReadStream,
  createWriteStream,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { copyFile, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { fileStamp } from '../../../shared/words/format';
import { indexesAnewAtStart, searchAnewAtStart } from '../../db/library/background-rebuild';
import type { Db } from '../../db/base/database';
import { CONVERTING_DIR, IMPORTING, UPLOADS_DIR } from '../../import/media/media-store';
import { COMING_DIR } from '../../db/media/coming';
import { TRIM_RECORDS_FILE } from '../../convert/trim/trim-records';
import { folderEntries } from '../../files/folder-entries';
import {
  removeSync,
  removeWhenLetGo,
  renameThroughLock,
  throughLock,
  throughLockLater,
} from '../../files/state-file';
import { SHARPENED_DIR } from '../../media/pictures/sharpened';
import { BLURRED_DIR } from '../../media/pictures/blurred';
import { DISPLAY_DIR } from '../../media/pictures/display-copies';
import { realPlace } from '../../media/contained';
import {
  ORIGINALS_DIR,
  ORIGINALS_STAGING_DIR,
  originalRelative,
  retainedOriginals,
  type OriginalDescriptor,
} from '../../import/media/originals-store';
import { errorCode, isFull } from '../../plain-errors';
import { isDamage, mendLibrary, type Pages, readPages } from '../pdf/pages';
import {
  copyOriginalSet,
  freshOriginalSet,
  heldOriginals,
  mergeOriginalSetSync,
  namedOriginals,
  ORIGINAL_DAMAGED,
  originalRoot,
  originalsPresent,
  originalSet,
  type LeftOutOriginal,
  type OriginalBackupSet,
} from '../media/original-backup';

/*
 * Backing up and restoring the library. A backup is a folder: the database,
 * copied with SQLite's online backup (consistent even while Drashti runs),
 * the media folder when asked for, and a note written last, so a backup
 * that did not finish is never taken for one that did. A restore cannot
 * swap the files under an open library, so it is asked for and done at the
 * next start, before the library opens: everything is copied in beside the
 * library first, the current library is kept as a backup of its own, and
 * only then is the backup put in place.
 */

export const LIBRARY_FILE = 'drashti.sqlite';
/**
 * What SQLite keeps beside a library, and plays into whatever library has that name next: where the library goes, each
 * goes. `-journal` is there when one was stopped as it was mended, or as it went into or out of WAL (alpha.31).
 */
const JOURNALS = ['-wal', '-shm', '-journal'];
export const MEDIA = 'Media';
const REQUEST = 'restore-request.json';
/** The time a request already done is given (s; in 2001), while something holds it so that it cannot be taken away. */
const REQUEST_DONE = 1e9;
export const NOTE = 'backup.json';
/** A scheduled backup's list of the media files it needs from the shared pool (Session 14). */
export const MANIFEST = 'media.json';
/** In the library kept before a restore: its damaged copies of originals the restore replaced (alpha.15). */
const DAMAGED_ORIGINALS = 'Damaged originals';
/** Files this big are streamed, so the progress moves while they copy. */
const STREAM_FROM = 16 * 1024 * 1024;

export interface BackupNote {
  app: string;
  schema: number;
  createdAt: string;
  media: boolean;
  /** Made by a schedule (Session 14): only these are ever removed by Drashti, in their folder. */
  scheduled?: boolean;
  /**
   * The media folder shared by the scheduled backups beside it (relative to
   * this backup, "../Media"), with MANIFEST listing the files this one needs.
   */
  mediaPool?: string;
  /** Required immutable sources, even in a library-only backup. */
  originals?: OriginalBackupSet;
  /**
   * Required originals missing or damaged in the library when the backup was made (alpha.15): left out, so
   * the library and everything else were still backed up. Not in `originals`; a check and a restore know.
   */
  originalsLeftOut?: LeftOutOriginal[];
  /** Media files that could not be read when it was made (alpha.31), by name: not in it. */
  mediaUnread?: string[];
}

const originalSchema = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  ext: z.enum(['pdf', 'pptx', 'ppt', 'key']),
  bytes: z
    .number()
    .int()
    .positive()
    .max(1024 ** 3),
});

const noteSchema: z.ZodType<BackupNote> = z.object({
  app: z.string(),
  schema: z.number().int(),
  createdAt: z.string(),
  media: z.boolean(),
  scheduled: z.boolean().optional(),
  mediaPool: z.string().optional(),
  originals: z
    .object({
      version: z.literal(1),
      files: z.array(originalSchema).max(100_000),
    })
    .optional(),
  originalsLeftOut: z
    .array(originalSchema.extend({ name: z.string().max(1000).optional() }))
    .max(100_000)
    .optional(),
  mediaUnread: z.array(z.string()).max(1_000_000).optional(),
});

/**
 * A backup's note as it is now: null when there is none, or what is there is no note; 'unread' when it is there and
 * cannot be read (kept only online by OneDrive, held by another program, a bad sector): its backup may be whole.
 */
export function noteNow(folder: string): BackupNote | 'unread' | null {
  let text: string;
  try {
    text = readFileSync(join(folder, NOTE), 'utf8');
  } catch (error) {
    return errorCode(error) === 'ENOENT' ? null : 'unread';
  }
  try {
    return noteSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** A note as it is read (null when it is missing, cannot be read or is not a backup's note). */
export function readNote(folder: string): BackupNote | null {
  const note = noteNow(folder);
  return note === 'unread' ? null : note;
}

const manifestSchema = z.object({ files: z.array(z.string().min(1).max(1024)).max(1_000_000) });

/** A plain path inside the pool: nothing that climbs out of it. */
const inThePool = (path: string) => !isAbsolute(path) && !path.split(/[\\/]/u).includes('..');

/** The media files a scheduled backup needs from its pool, or null when its list cannot be read. */
export function readManifest(folder: string): string[] | null {
  try {
    const files = manifestSchema.parse(JSON.parse(readFileSync(join(folder, MANIFEST), 'utf8'))).files;
    return files.every(inThePool) ? files : null;
  } catch {
    return null;
  }
}

/**
 * The name of a copy openDatabase keeps before upgrading a library (drashti.sqlite.v<N>.bak), N the version it holds:
 * one rule for Restore and for its removal once the update is known good (library/backup/upgrade-copies.ts). Written out as
 * private-files.test.ts pins it, beside the start's narrowing (private-files.ts UPGRADE_COPY).
 */
export const UPGRADE_COPY = /^drashti\.sqlite\.v\d+\.bak$/u;

/**
 * The copies openDatabase keeps before upgrading a library (drashti.sqlite.v<N>.bak). They
 * belong to the library beside them: the next upgrade keeps one made since the library last
 * changed, and replaces an older one with the library as it finds it. So they move with
 * their library.
 */
function upgradeCopies(dir: string): string[] {
  try {
    return readdirSync(dir).filter((name) => UPGRADE_COPY.test(name));
  } catch {
    return [];
  }
}

const noteText = (note: BackupNote) => `${JSON.stringify(note, null, 2)}\n`;

/** A folder in `parent` that does not exist yet: "name", else "name (2)"... */
export function freshFolder(parent: string, name: string): string {
  let folder = join(parent, name);
  for (let n = 2; existsSync(folder); n++) folder = join(parent, `${name} (${String(n)})`);
  return folder;
}

/** What is at `path` itself (a link as a link, not what it leads to), or null when nothing is. */
function itself(path: string) {
  try {
    return lstatSync(path);
  } catch {
    return null;
  }
}

/**
 * Where the copies' service makes a video's smaller copy (convert/lighter-copies/proxy-service.ts), named here so a backup does not
 * load that service; backup-proxy-work.test.ts holds the two together.
 */
const PROXY_WORK_DIR = 'video-proxy-work';

/**
 * A media folder's folders that a backup leaves out: conversions going on (not the library's yet) and
 * pictures' sharpened copies (Session 26f: made again from the pictures after a restore), and (Session 54) files
 * phones are sending; and (alpha.31, IMPORTING) a file an import is copying.
 */
// Blurred copies (Session 55, Part 5) are left out as the sharpened ones are: each can be made again.
// So is the folder a video's smaller copy is made in (S36): a half-made copy is not the library's, and a whole one is
// put in the media folder's own folders, where it is backed up.
const LEFT_OUT = new Set([
  CONVERTING_DIR,
  COMING_DIR,
  SHARPENED_DIR,
  BLURRED_DIR,
  DISPLAY_DIR,
  UPLOADS_DIR,
  ORIGINALS_STAGING_DIR,
  PROXY_WORK_DIR,
]);
/**
 * A song's drawn shape (alpha.31, convert/edit/video-analysis.ts), left out too: it is made again as the song plays, and
 * a plain line stands there until then. A video's goes along: its editor waits for it.
 */
const SONG_SHAPE = /^video-analysis[\\/][0-9a-f]{64}-song-v\d+\.json$/u;

/**
 * The files in a folder and below (regular files only, symbolic links not followed), with their sizes.
 * What of a media folder can be made again, or is not whole yet, is left out.
 */
export async function filesIn(dir: string): Promise<{ path: string; bytes: number }[]> {
  const found: { path: string; bytes: number }[] = [];
  const walk = async (at: string): Promise<void> => {
    let entries;
    try {
      entries = await folderEntries(at);
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return;
      throw error;
    }
    for (const entry of entries) {
      const full = join(at, entry.name);
      if (entry.isDirectory()) {
        if (at === dir && (LEFT_OUT.has(entry.name) || entry.name.startsWith(IMPORTING))) continue;
        await walk(full);
      } else if (entry.isFile() && !SONG_SHAPE.test(relative(dir, full)))
        try {
          found.push({ path: relative(dir, full), bytes: (await stat(full)).size });
        } catch (error) {
          // Gone since the folder was read (a file being replaced): nothing to copy.
          if (errorCode(error) !== 'ENOENT') throw error;
        }
    }
  };
  await walk(dir);
  return found;
}

/** A media file could not be read (alpha.31): not the backup drive's fault, and the other files still go. */
export class FileUnread extends Error {}

/** A file's bytes, to copy: what stops the reading is told apart from what stops the writing. */
export async function* bytesIn(file: string, highWaterMark: number): AsyncGenerator<Buffer> {
  try {
    yield* createReadStream(file, { highWaterMark }) as AsyncIterable<Buffer>;
  } catch (error) {
    if (errorCode(error) === 'ENOENT' && !existsSync(file)) throw error;
    throw new FileUnread('A media file could not be read.', { cause: error });
  }
}

/** A media file as the library has it. `used`: 1 where it is neither deleted nor lost at its import. */
export interface MediaRow {
  path: string;
  name: string;
  bytes: number | null;
  used: 0 | 1;
}

/** The library's media files by path, in one query. */
export function mediaRows(db: Db): Map<string, MediaRow> {
  // Of two rows with one path, the one in use is last.
  const rows = db
    .prepare(
      `SELECT path, name, bytes, deleted_at IS NULL AND missing = 0 AS used FROM media
        WHERE path <> '' ORDER BY used`,
    )
    .all() as MediaRow[];
  return new Map(rows.filter((row) => inThePool(row.path)).map((row) => [row.path, row]));
}

/** Those of another size than they came with: cut short on this computer (alpha.31). */
export const cutShort = (
  rows: ReadonlyMap<string, MediaRow>,
  files: readonly { path: string; bytes: number }[],
): string[] =>
  files
    .filter(({ path, bytes }) => {
      const row = rows.get(path.split(sep).join('/'));
      return row?.used === 1 && (row.bytes ?? bytes) !== bytes;
    })
    .map((file) => file.path);

/** Media files by their names in the library, else their own. Original documents have words of their own. */
export const mediaNames = (rows: ReadonlyMap<string, MediaRow>, paths: readonly string[]): string[] =>
  paths
    .map((path) => path.split(sep).join('/'))
    .filter((path) => !path.startsWith(`${ORIGINALS_DIR}/`))
    .map((path) => rows.get(path)?.name ?? basename(path));

/** Copy a folder's files, reporting the bytes copied so far; those that could not be read are added to `unread`. */
async function copyFolder(
  files: Awaited<ReturnType<typeof filesIn>>,
  from: string,
  to: string,
  onProgress: (done: number, total: number) => void,
  unread: string[],
): Promise<number> {
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  let done = 0;
  let copied = 0;
  await mkdir(to, { recursive: true });
  for (const file of files) {
    const source = join(from, file.path);
    const target = join(to, file.path);
    await mkdir(dirname(target), { recursive: true });
    try {
      // A clone where the disk can (the same APFS volume), else a plain copy. Refused, the pieces say which side it was.
      const clone = () => copyFile(source, target, constants.COPYFILE_FICLONE);
      const cloned =
        file.bytes < STREAM_FROM &&
        (await clone().then(
          () => true,
          () => false,
        ));
      if (cloned) done += file.bytes;
      else {
        await pipeline(
          bytesIn(source, 1024 * 1024),
          new Transform({
            transform(chunk: Buffer, _encoding, next) {
              done += chunk.length;
              onProgress(done, total);
              next(null, chunk);
            },
          }),
          createWriteStream(target),
        );
      }
      copied++;
    } catch (error) {
      // Gone since the folder was read (a file being replaced): it is not part of this backup.
      const gone = errorCode(error) === 'ENOENT' && !existsSync(source);
      if (!gone && !(error instanceof FileUnread)) throw error;
      // Never the half of it that was read, nor an empty one.
      await removeWhenLetGo(target);
      if (!gone) unread.push(file.path);
    }
    onProgress(done, total);
  }
  return copied;
}

/** Every page, whatever the size of the library. */
const ALL_PAGES = 0x7fffffff;

/**
 * The library copied whole, off Main (a backup worker's: the last of it waits for the drive). In one go, holding nobody
 * up (WAL): a hundred pages at a turn, as is usual, begins again at every write of Drashti's between two turns, and on a
 * slow disk in a busy sabha never ended (alpha.33).
 */
export async function copyLibrary(file: string, to: string): Promise<void> {
  const db = new Database(file, { fileMustExist: true });
  try {
    db.pragma('busy_timeout = 5000');
    await db.backup(to, { progress: () => ALL_PAGES });
  } finally {
    db.close();
  }
}

export interface BackupOptions {
  /** The media folder to copy too, or null for the library only. */
  mediaDir: string | null;
  app: string;
  schema: number;
  now: Date;
  /** Copies the library's file to `to` (copyLibrary, in a backup worker); by the connection given when left out. */
  copy?: (to: string) => Promise<void>;
  /** Reads the copy of the library back before anything else is copied: it throws where the copy is not whole. */
  check?: (copy: string) => Promise<unknown>;
  /** Media bytes copied so far, of the total. */
  onProgress?: (done: number, total: number) => void;
  /** Stopped, and its half done folder could not be removed: it is there still. */
  onLeft?: (folder: string) => void;
}

/**
 * A damaged library as it is, for whoever repairs it (alpha.31): with no note beside it and no backup's name, so nobody
 * takes it for a backup and it is never restored. Always a new folder.
 */
export async function copyDamagedLibrary(db: Db, into: string, now: Date): Promise<string> {
  const folder = freshFolder(into, `Drashti damaged library ${fileStamp(now)}`);
  await mkdir(folder, { recursive: true });
  try {
    await db.backup(join(folder, LIBRARY_FILE));
    return folder;
  } catch (error) {
    await rm(folder, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Back up into a new folder in `into`; returns that folder, how many media files went with it, (alpha.15) the
 * required originals left out because they were missing or damaged in the library, and (alpha.31) the names of media
 * files that could not be read, and of those that are damaged here, so there too.
 */
export async function backupLibrary(
  db: Db,
  into: string,
  options: BackupOptions,
): Promise<{
  folder: string;
  mediaFiles: number;
  originalsLeftOut?: LeftOutOriginal[];
  mediaUnread?: string[];
  mediaDamaged?: string[];
}> {
  const name = `Drashti backup ${fileStamp(options.now)}`;
  // Its name says so until it is whole (alpha.31): one a power cut stopped looked like any other on the stick.
  const folder = freshFolder(into, `${name} (not finished)`);
  await mkdir(folder, { recursive: true });
  try {
    if (options.copy) await options.copy(join(folder, LIBRARY_FILE));
    else await db.backup(join(folder, LIBRARY_FILE));
    await options.check?.(join(folder, LIBRARY_FILE));
    const originals = freshOriginalSet(join(folder, LIBRARY_FILE));
    const originalMedia = originalRoot(db.name, options.mediaDir);
    const mediaDir = options.mediaDir !== null && existsSync(options.mediaDir) ? options.mediaDir : null;
    const unread: string[] = [];
    const files = mediaDir ? await filesIn(mediaDir) : [];
    let mediaFiles = mediaDir
      ? await copyFolder(
          files,
          mediaDir,
          join(folder, MEDIA),
          options.onProgress ?? (() => undefined),
          unread,
        )
      : 0;
    let rows = new Map<string, MediaRow>();
    try {
      if (mediaDir) rows = mediaRows(db);
    } catch {
      // Only names and words are lost: everything is copied.
    }
    const mediaUnread = mediaNames(rows, unread);
    const mediaDamaged = mediaNames(
      rows,
      cutShort(rows, files).filter((path) => !unread.includes(path)),
    );
    const words = {
      ...(mediaUnread.length ? { mediaUnread } : {}),
      ...(mediaDamaged.length ? { mediaDamaged } : {}),
    };
    let held = originals;
    let leftOut: LeftOutOriginal[] = [];
    if (originals) {
      if (!originalMedia) throw new Error('The library has no managed folder for its required originals.');
      // One missing or damaged never stops the backup (alpha.15): it is left out, and the note says which.
      const missing = await copyOriginalSet(originalMedia, join(folder, MEDIA), originals);
      if (missing.length) {
        held = heldOriginals(originals, missing);
        leftOut = namedOriginals(join(folder, LIBRARY_FILE), missing);
        // A damaged one the media copy took is not kept as if it were the original.
        for (const original of missing) {
          const copy = join(folder, MEDIA, originalRelative(original));
          if (existsSync(copy)) {
            await rm(copy, { force: true });
            mediaFiles--;
          }
        }
      }
    }
    // Written last: a folder without it is a backup that did not finish.
    await writeFile(
      join(folder, NOTE),
      noteText({
        app: options.app,
        schema: options.schema,
        createdAt: options.now.toISOString(),
        media: mediaDir !== null,
        ...(held ? { originals: held } : {}),
        ...(leftOut.length ? { originalsLeftOut: leftOut } : {}),
        ...(mediaUnread.length ? { mediaUnread } : {}),
      }),
    );
    const whole = freshFolder(into, name);
    // Held for long (a virus scanner on Windows), it keeps the name it has: its note says that it is whole.
    const done = await throughLockLater(() => rename(folder, whole)).then(
      () => whole,
      () => folder,
    );
    return { folder: done, mediaFiles, ...(leftOut.length ? { originalsLeftOut: leftOut } : {}), ...words };
  } catch (error) {
    // Nothing half-done is left behind to be taken for a backup later. Held, it keeps the name that says so.
    await rm(folder, { recursive: true, force: true }).catch(() => {
      options.onLeft?.(folder);
    });
    throw error;
  }
}

export type BackupCheck =
  | {
      ok: true;
      media: boolean;
      schema: number;
      note: BackupNote;
      /** A scheduled backup's media: the pool folder and the files it needs there (else null). */
      pool: { dir: string; files: string[] } | null;
      originals?: { root: string; set: OriginalBackupSet };
    }
  | { ok: false; code: 'no-library' | 'unfinished' | 'unreadable' | 'newer'; message: string };

export const BACKUP_UNREAD =
  'The library in that backup cannot be read. Is its drive still connected, and not locked?';
const BACKUP_DAMAGED =
  'The library in that backup is damaged, or its copy stopped part-way: copy the backup again, or choose another one.';

/** Whether a folder holds a finished backup this Drashti can restore. Its library's pages are not read (pages.ts). */
export function checkBackup(folder: string, latestSchema: number): BackupCheck {
  const file = join(folder, LIBRARY_FILE);
  if (!existsSync(file))
    return {
      ok: false,
      code: 'no-library',
      message: 'That folder is not a Drashti backup: it has no library (drashti.sqlite) in it.',
    };
  let note: BackupNote;
  try {
    note = noteSchema.parse(JSON.parse(readFileSync(join(folder, NOTE), 'utf8')));
  } catch {
    return {
      ok: false,
      code: 'unfinished',
      message: 'That backup did not finish (its backup.json note is missing), so it may not be whole.',
    };
  }
  let schema: number;
  let required: OriginalBackupSet | undefined;
  try {
    const db = new Database(file, { readonly: true, fileMustExist: true });
    try {
      schema = db.pragma('user_version', { simple: true }) as number;
      const files = schema <= latestSchema ? retainedOriginals(db) : [];
      if (files.length) required = { version: 1, files };
    } finally {
      db.close();
    }
  } catch (error) {
    // A stick that is locked or was pulled out is no damaged library.
    return { ok: false, code: 'unreadable', message: isDamage(error) ? BACKUP_DAMAGED : BACKUP_UNREAD };
  }
  if (schema > latestSchema)
    return {
      ok: false,
      code: 'newer',
      message: 'That backup was made by a newer Drashti: update Drashti first.',
    };
  // Each original the library needs is in the backup, or (alpha.15) listed as left out when it was made.
  const listedIn = (list: readonly OriginalDescriptor[] | undefined, original: OriginalDescriptor) =>
    list?.some(
      (listed) =>
        listed.sha256 === original.sha256 && listed.ext === original.ext && listed.bytes === original.bytes,
    ) ?? false;
  if (
    required &&
    !required.files.every(
      (original) => listedIn(note.originals?.files, original) || listedIn(note.originalsLeftOut, original),
    )
  )
    return {
      ok: false,
      code: 'unfinished',
      message:
        'That backup is not whole: it does not list every original document its library needs (the PDF and PowerPoint files kept for editing), so it cannot be restored.',
    };
  let pool: { dir: string; files: string[] } | null = null;
  if (
    !existsSync(join(folder, MEDIA)) &&
    note.mediaPool !== undefined &&
    (note.media || (note.originals?.files.length ?? 0) > 0)
  ) {
    // Drashti only ever shares the Media folder beside its backups: a note naming another folder is not its own
    // (security PATH-2), so nothing of the computer's is read in as the backup's media.
    if (note.mediaPool !== '../Media')
      return {
        ok: false,
        code: 'unfinished',
        message:
          'That backup’s media is not where Drashti keeps it (the shared Media folder beside it), so it cannot be restored whole.',
      };
    const dir = join(folder, note.mediaPool);
    const files = readManifest(folder);
    if (!files?.every((file) => existsSync(join(dir, file))))
      return {
        ok: false,
        code: 'unfinished',
        message:
          'That backup’s media is not all there (the shared Media folder beside it is missing files), so it cannot be restored whole.',
      };
    if (
      note.originals &&
      !note.originals.files.every((original) =>
        files.includes(originalRelative(original).split(/[\\/]/u).join('/')),
      )
    )
      return {
        ok: false,
        code: 'unfinished',
        message:
          'That backup’s media is not all there (its list of shared files leaves out an original document its library needs), so it cannot be restored whole.',
      };
    pool = { dir, files };
  }
  const media = note.originals ? note.media : pool !== null || existsSync(join(folder, MEDIA));
  if (media && !pool && !existsSync(join(folder, MEDIA)))
    return { ok: false, code: 'unfinished', message: 'The backup’s media is missing.' };
  const root = pool?.dir ?? join(folder, MEDIA);
  // Its Media folder (or the shared pool) is really where the backup is, not a link to another place (PATH-2). One
  // that is not there at all is missing, not a link (N16). A real folder whose real place cannot be found (some RAM-disk
  // and FUSE volumes) is refused as well, in words that say so (gatekeeper27 L12, the owner's O5 A); a link stays a
  // link, wherever it leads.
  const place = media || note.originals ? realPlace(pool ? dirname(folder) : folder, root) : undefined;
  if ((media || note.originals) && !place?.inside) {
    const found = itself(root);
    if (!found) return { ok: false, code: 'unfinished', message: 'The backup’s media is missing.' };
    return place === null && !found.isSymbolicLink()
      ? {
          ok: false,
          code: 'unfinished',
          message: `Drashti couldn’t check where the backup’s folder leads: ${root}.`,
        }
      : {
          ok: false,
          code: 'unfinished',
          message:
            'That backup’s Media folder leads outside the backup (it is a link to another place), so it cannot be restored.',
        };
  }
  if (note.originals && !originalsPresent(root, note.originals))
    return {
      ok: false,
      code: 'unfinished',
      message:
        'That backup is not whole: an original document it lists (a PDF or PowerPoint file kept for editing) is missing from it, so it cannot be restored.',
    };
  return {
    ok: true,
    media,
    schema,
    note,
    pool,
    ...(note.originals ? { originals: { root, set: note.originals } } : {}),
  };
}

const requestSchema = z.object({ from: z.string().min(1), anyway: z.boolean().optional() });
/** Ask for a restore from `from` at the next start. Each request has words of its own: `id` tells it from one done. */
export function requestRestore(userData: string, from: string, anyway = false): void {
  writeFileSync(
    join(userData, REQUEST),
    JSON.stringify({ from, ...(anyway ? { anyway } : {}), id: randomUUID() }),
  );
}

/**
 * The request to restore, taken away for good: its words ('' when they cannot be read), or null with none and with one
 * done already. One held so that it cannot be taken away (a virus checker reads a file seconds old) is marked as done by
 * its own time, which a file held takes and a full drive has room for, and every later start passes it over (alpha.31).
 */
function takeRequest(userData: string): string | null {
  const request = join(userData, REQUEST);
  if (!existsSync(request)) return null;
  let words: string | null = '';
  try {
    if (statSync(request).mtimeMs === REQUEST_DONE * 1000) words = null;
    else
      throughLock(() => {
        words = readFileSync(request, 'utf8');
      });
  } catch {
    // Not to be read: taken away all the same.
  }
  try {
    throughLock(() => {
      rmSync(request, { force: true });
    });
  } catch {
    utimesSync(request, REQUEST_DONE, REQUEST_DONE);
  }
  return words;
}

/** The restart for it was refused (alpha.31): never at some later start, over what was changed since. */
export function withdrawRestore(userData: string): void {
  takeRequest(userData);
}

type CheckFailure = Extract<BackupCheck, { ok: false }>['code'];

export type RestoreOutcome =
  | { restored: false; code: null; message: null }
  | {
      restored: false;
      code: 'bad-request' | 'copy-failed' | 'swap-failed' | 'put-back' | 'still-copying' | CheckFailure;
      message: string;
    }
  | {
      restored: true;
      from: string;
      keptIn: string;
      media: boolean;
      /** The current library's originals that were missing or damaged, so not in its kept copy (alpha.15). */
      originalsNotKept?: number;
      /** Part of it is damaged, and the person said to try it (alpha.31). */
      damaged?: true;
    };

/**
 * A file a scheduled backup lists, refused at the copy (security PATH-2). Its message is poolRefusal()'s; its words,
 * shown after "The library was not restored:", are the owner's (gatekeeper27 L11, O5 A), for the two kinds a copy
 * meets: a folder, and a file reached through a link (a listed file that is itself a link too, the lead's Rec A). The
 * rest (a file gone since the check, or neither a file nor a folder) keep "an unexpected error".
 */
class PoolRefused extends Error {
  readonly words: string | null;
  constructor(dir: string, file: string) {
    super(poolRefusal(dir, file));
    const what = itself(join(dir, file));
    this.words = what?.isDirectory()
      ? `the backup’s shared media holds a folder, not a file: ${file}`
      : what?.isSymbolicLink() || what?.isFile()
        ? `the backup’s shared media reaches a file through a link to another place: ${file}`
        : null;
  }
}

const reason = (error: unknown) => {
  if (error instanceof PoolRefused && error.words) return error.words;
  const code = errorCode(error);
  if (isFull(error)) return 'this computer’s drive is full';
  if (code === 'EACCES' || code === 'EPERM' || code === 'EBUSY')
    return 'a file could not be written (no permission, or in use)';
  if (code === 'ENOENT') return 'a file of the backup is missing';
  if (code === ORIGINAL_DAMAGED)
    return 'an original document (a PDF or PowerPoint file kept for editing) is damaged';
  return code ?? 'an unexpected error';
};

/**
 * Why a file a scheduled backup lists is not taken from its shared media pool (security PATH-2), in words that tell a
 * missing file, a folder and a link apart (N16). Asked only once the copy has refused it, so a plain file there is one
 * reached through a linked folder.
 */
export function poolRefusal(dir: string, file: string): string {
  const what = itself(join(dir, file));
  if (!what) return `The backup’s shared media is missing a file it lists: ${file}`;
  if (what.isSymbolicLink()) return `The backup’s shared media holds a link, not a file: ${file}`;
  if (what.isDirectory()) return `The backup’s shared media holds a folder, not a file: ${file}`;
  if (what.isFile())
    return `The backup’s shared media reaches a file through a link to another place: ${file}`;
  return `The backup’s shared media holds something other than a file: ${file}`;
}

/** A restore putting the backup in place: its journal, written before the first move and removed once it has answered. */
export const RESTORE_JOURNAL = 'restore-in-progress.json';
/** Starts that try to finish a restore stopped part way, before the next one undoes it instead (gatekeeper27 L7). */
const FINISH_ATTEMPTS = 3;

/** A library file as found: its size and last change, enough to tell it is the same file, unchanged. */
const markSchema = z.object({ size: z.number().int().nonnegative(), mtimeMs: z.number() });
type Mark = z.infer<typeof markSchema>;
function markOf(file: string): Mark | null {
  const found = itself(file);
  return found?.isFile() ? { size: found.size, mtimeMs: found.mtimeMs } : null;
}
const sameMark = (a: Mark | null, b: Mark | null) =>
  a === null || b === null ? a === b : a.size === b.size && a.mtimeMs === b.mtimeMs;

/** A folder's own name, never a path: a journal names nothing outside the data folder's Backups. */
const folderName = z
  .string()
  .min(1)
  .max(255)
  .refine((name) => !/[\\/]/u.test(name) && name !== '.' && name !== '..');

const journalSchema = z.object({
  version: z.literal(1),
  /**
   * The backup's folder name, for the answer only: any text (reviewer27's L7 NIT-2), since a Mac or Linux folder's name
   * may hold a backslash, and nothing is opened by it.
   */
  from: z.string().min(1).max(1024),
  /** Backups/<keptIn>: the library from before, kept as a finished backup. */
  keptIn: folderName,
  media: z.boolean(),
  /** An originals-only backup's originals, merged into the media from before. */
  originals: z.object({ version: z.literal(1), files: z.array(originalSchema).max(100_000) }).optional(),
  trimRecords: z.boolean(),
  originalsNotKept: z.number().int().positive().optional(),
  damaged: z.literal(true).optional(),
  /** The library file live when it was written: still live, with the backup's copied beside it, it was stopped before the swap. */
  library: markSchema.nullable(),
  /**
   * Its journal files then (reviewer27's SHOULD-1): a Drashti that ran since and was stopped before it wrote its changes
   * into the library file leaves them in its -wal, the library file as it was.
   */
  wal: markSchema.nullable(),
  shm: markSchema.nullable(),
  /** The backup's library file copied in: live, with no copy left beside it, it was stopped after the swap. */
  incoming: markSchema,
  /** Starts since that tried to finish it. */
  attempts: z.number().int().nonnegative(),
});
type Journal = z.infer<typeof journalSchema>;

/**
 * Where the library from before the last restore is, until a start with the restored one has shown its window (alpha.31):
 * a start before that is still the restoring one.
 */
export const FROM_BEFORE = 'library-from-before.json';
const fromBeforeSchema = z.object({
  from: z.string().min(1).max(1024),
  keptIn: folderName,
  media: z.boolean(),
  originalsNotKept: z.number().int().positive().optional(),
  damaged: z.literal(true).optional(),
  /** It is being put back: the copy of it beside the library is whole. `out`: upgrade copies that leave with the other. */
  back: z.object({ failedIn: folderName, out: z.array(folderName).max(1000) }).optional(),
});
type FromBefore = z.infer<typeof fromBeforeSchema>;
function readFromBefore(userData: string): FromBefore | null {
  try {
    return fromBeforeSchema.parse(JSON.parse(readFileSync(join(userData, FROM_BEFORE), 'utf8')));
  } catch {
    return null;
  }
}

/** The restore is over: the window is there, or the library from before is. */
export function restoreSettled(userData: string): void {
  const note = join(userData, FROM_BEFORE);
  try {
    rmSync(note, { force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Not to be taken away: empty, it says nothing.
    writeFileSync(note, '');
  }
}

/** The restore a start before this one did, when that start never showed its window. */
export function restoreNotShown(userData: string): RestoreOutcome | null {
  const before = readFromBefore(userData);
  if (!before || !existsSync(join(userData, LIBRARY_FILE))) return null;
  const { from, keptIn, media, originalsNotKept, damaged } = before;
  return {
    restored: true,
    from,
    keptIn,
    media,
    ...(originalsNotKept ? { originalsNotKept } : {}),
    ...(damaged ? { damaged } : {}),
  };
}

/** A restore still copying the backup in (alpha.31): written before the first copy, gone once its journal is there. */
const RESTORE_COPYING = 'restore-copying.json';
const copyingSchema = z.object({ from: z.string().min(1).max(1024), keptIn: folderName });

const readJournal = (file: string): Journal | null => {
  try {
    return journalSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
};

/**
 * Written whole, on the disk itself, before it is renamed into place (as the screen setup is, in screens-setup.ts): a
 * power cut leaves the journal whole or not there, and never after a move it tells of. Throws when it cannot.
 */
function writeJournal(file: string, journal: Journal | FromBefore): void {
  const partial = `${file}.tmp`;
  const fd = openSync(partial, 'w');
  try {
    writeSync(fd, `${JSON.stringify(journal)}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameThroughLock(partial, file);
  // The rename on the disk too (not on Windows, which cannot open a folder for it).
  if (process.platform !== 'win32')
    try {
      const folder = openSync(dirname(file), 'r');
      try {
        fsyncSync(folder);
      } finally {
        closeSync(folder);
      }
    } catch {
      // In place either way: a folder that cannot be synced leaves the rename to the system.
    }
}

/** A file's bytes on the disk itself, not only in the system's memory. Throws when they cannot be. */
function flush(file: string): void {
  let fd = -1;
  throughLock(() => {
    fd = openSync(file, 'r+');
  });
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Where a restore puts things: in the data folder, and the kept copy of the library from before in its Backups. */
function placement(userData: string, keptName: string) {
  const current = join(userData, LIBRARY_FILE);
  return {
    userData,
    current,
    mediaDir: join(userData, MEDIA),
    incomingDb: `${current}.restoring`,
    incomingMedia: join(userData, `${MEDIA}.restoring`),
    incomingTrimRecords: join(userData, `${TRIM_RECORDS_FILE}.restoring`),
    journal: join(userData, RESTORE_JOURNAL),
    keptIn: join(userData, 'Backups', keptName),
  };
}
type Placement = ReturnType<typeof placement>;

/**
 * Tidying only (gatekeeper27 L8): a copy brought in that cannot be removed (held on Windows) never changes the
 * answer. The next restore takes it up: its first step removes the media one, and writes the others over (a Trim
 * records one left is never taken for the backup's: only one this restore copied is put in place).
 */
function cleanUp(p: Placement): void {
  for (const leftover of [
    p.incomingMedia,
    p.incomingDb,
    ...JOURNALS.map((journal) => `${p.incomingDb}${journal}`),
    p.incomingTrimRecords,
    `${p.journal}.tmp`,
  ])
    try {
      removeSync(leftover);
    } catch {
      // Left as said above.
    }
}

/** Once the restore has answered. One that cannot be removed is told apart from a stop at the next start. */
function removeJournal(p: Placement): void {
  try {
    rmSync(p.journal, { force: true });
  } catch {
    // Told apart, as said.
  }
}

/**
 * The Media folder moved: Windows moves no folder while a file in it is open, and a virus check can be reading gigabytes
 * just copied in. No window is there yet, and the whole restore would have to be asked for again: it waits 5.7 s at most.
 */
const moveMedia = (from: string, to: string) => {
  renameThroughLock(from, to, [25, 50, 100, 500, 1000, 2000, 2000]);
};

interface Move {
  run: () => void;
  back?: () => void;
  /** Its way back runs after every other's (the journal files, reviewer27's L7 NIT-1). */
  backLast?: boolean;
}

/**
 * Step 2's moves before the library file, each done only when the disk shows it is not done yet, so a start after a
 * stop goes on from there (gatekeeper27 L7). Each way back goes only as far as the disk shows its move went, so all
 * are tried, whichever start made the moves: a failure puts the whole swap back.
 */
function restoreMoves(p: Placement, j: Journal): Move[] {
  const keptMedia = join(p.keptIn, MEDIA);
  const trimRecords = join(p.userData, TRIM_RECORDS_FILE);
  const keptTrimRecords = join(p.keptIn, TRIM_RECORDS_FILE);
  const moves: Move[] = [];
  if (j.media)
    moves.push(
      {
        // The media from before out, unless the backup's is in already (or there was none).
        run: () => {
          if (existsSync(p.incomingMedia) && existsSync(p.mediaDir)) moveMedia(p.mediaDir, keptMedia);
        },
        back: () => {
          if (existsSync(keptMedia) && !existsSync(p.mediaDir)) moveMedia(keptMedia, p.mediaDir);
        },
      },
      {
        run: () => {
          if (existsSync(p.incomingMedia)) moveMedia(p.incomingMedia, p.mediaDir);
        },
        back: () => {
          if (existsSync(p.mediaDir) && !existsSync(p.incomingMedia)) moveMedia(p.mediaDir, p.incomingMedia);
        },
      },
    );
  // A damaged copy in the current library where the backup's whole one goes is kept aside with the library
  // from before, and replaced (alpha.15). Merged again, what is merged already is skipped.
  const originals = j.originals;
  if (!j.media && originals)
    moves.push({
      run: () => {
        mergeOriginalSetSync(p.incomingMedia, p.mediaDir, originals, {
          moveBadTo: join(p.keptIn, DAMAGED_ORIGINALS),
        });
      },
    });
  moves.push(
    {
      // Move the old library's Trim records before the database swap. Even if the new library cannot
      // write its records at startup, a restart cannot read these cuts into it.
      run: () => {
        if (existsSync(trimRecords)) renameThroughLock(trimRecords, keptTrimRecords);
      },
      back: () => {
        if (existsSync(keptTrimRecords) && !existsSync(trimRecords))
          renameThroughLock(keptTrimRecords, trimRecords);
      },
    },
    {
      run: () => {
        for (const name of upgradeCopies(p.userData))
          renameThroughLock(join(p.userData, name), join(p.keptIn, name));
      },
      back: () => {
        for (const name of upgradeCopies(p.keptIn))
          if (!existsSync(join(p.userData, name)))
            renameThroughLock(join(p.keptIn, name), join(p.userData, name));
      },
    },
    {
      // The old journal files go before the library file: left beside the restored library, SQLite would replay
      // them into it.
      backLast: true,
      run: () => {
        for (const suffix of JOURNALS)
          throughLock(() => {
            rmSync(`${p.current}${suffix}`, { force: true });
          });
      },
      back: () => {
        for (const suffix of JOURNALS) {
          const kept = join(p.keptIn, `${LIBRARY_FILE}${suffix}`);
          if (existsSync(kept) && !existsSync(`${p.current}${suffix}`))
            copyFileSync(kept, `${p.current}${suffix}`);
        }
      },
    },
  );
  return moves;
}

/**
 * 2. The backup put in place with renames, which are quick and whole, the library file last; or with `finish` false,
 * the swap put back whole. Every way out of here answers, and removes the restore's journal.
 */
function putInPlace(p: Placement, j: Journal, finish: boolean): RestoreOutcome {
  const moves = restoreMoves(p, j);
  let failure: unknown;
  let swapped = false;
  if (finish)
    try {
      for (const move of moves) move.run();
      renameThroughLock(p.incomingDb, p.current);
      swapped = true;
    } catch (error) {
      failure = error;
    }
  if (swapped) return finished(p, j);
  // Put back what had moved, as far as that goes; the message says where the old library is kept.
  try {
    // The journal files' way back last (reviewer27's L7 NIT-1): put back, they carry a new time, so a start after a stop
    // before the rest went back would take the journal for one Drashti had run past, and open the library from before
    // with the backup's media. Not back yet, they are as the next start expects, and it finishes the restore.
    const backs = moves.reverse();
    for (const move of [
      ...backs.filter((m) => m.backLast !== true),
      ...backs.filter((m) => m.backLast === true),
    ])
      move.back?.();
  } catch {
    // Nothing more to try.
  }
  // The journal first (reviewer27's INFO 1): a copy that cannot be removed then never leaves one a later start resumes.
  removeJournal(p);
  cleanUp(p);
  // Undone, the Media folder from before is back in place, not in the copy. Written once the journal is gone, so a start
  // after a stop never finds the note changed.
  noteWhatIsKept(p);
  return {
    restored: false,
    code: 'swap-failed',
    message: `The library was not restored completely (${reason(failure)}). The library from before is kept in Backups/${basename(p.keptIn)} in Drashti’s data folder.`,
  };
}

/** The kept copy's note says what is in it (reviewer27's NIT-1): no media, when the Media folder never moved there. */
function noteWhatIsKept(p: Placement): void {
  try {
    const written = readNote(p.keptIn);
    if (!written?.media || existsSync(join(p.keptIn, MEDIA))) return;
    // Its original documents never came there either: listed as there, they would have it refused for good.
    const { originals, originalsLeftOut = [], ...rest } = written;
    const leftOut = [
      ...originalsLeftOut,
      ...namedOriginals(join(p.keptIn, LIBRARY_FILE), originals?.files ?? []),
    ];
    // Beside it first: a full drive, or a stop now, leaves the note there is.
    const note = join(p.keptIn, NOTE);
    writeFileSync(
      `${note}.tmp`,
      noteText({ ...rest, media: false, ...(leftOut.length ? { originalsLeftOut: leftOut } : {}) }),
    );
    renameThroughLock(`${note}.tmp`, note);
  } catch {
    // As written: Drashti refuses a copy that lacks the media its note claims.
  }
}

/** The backup's library in place: its Trim records last, what was brought in tidied, the journal removed. */
function finished(p: Placement, j: Journal): RestoreOutcome {
  // Its Trim records last, once the library they belong to is in place (gatekeeper27 L9): stopped before this, the
  // library from before never reads them. Refused, the restored library starts without them, as before; the backup
  // it came from keeps them.
  if (j.trimRecords)
    try {
      renameThroughLock(p.incomingTrimRecords, join(p.userData, TRIM_RECORDS_FILE));
    } catch {
      // As said above (or put in already, by the start that was stopped).
    }
  cleanUp(p);
  const fromBefore = join(p.userData, FROM_BEFORE);
  try {
    writeJournal(fromBefore, fromBeforeSchema.parse(j));
  } catch {
    // The restore itself can have filled the drive: the journal, which says the same, takes the name.
    try {
      renameThroughLock(p.journal, fromBefore);
    } catch {
      // This start alone knows of it.
    }
  }
  removeJournal(p);
  return {
    restored: true,
    from: j.from,
    keptIn: j.keptIn,
    media: j.media,
    ...(j.originalsNotKept ? { originalsNotKept: j.originalsNotKept } : {}),
    ...(j.damaged ? { damaged: j.damaged } : {}),
  };
}

/**
 * At start, before a request is read: a restore stopped while it put the backup in place (the computer off, Drashti
 * killed) is finished, as it was asked; after FINISH_ATTEMPTS starts that could not finish it, it is undone whole
 * (gatekeeper27 L7, the lead's ruling A). Its journal is taken only for the stop it tells of: the library from before
 * still live with the backup's copied beside it, it and its -wal as they were; or the backup's library live, with no copy
 * and no -wal beside it. One that a start which answered could not remove (Drashti has run since), or that cannot be
 * read, is removed.
 */
function stoppedRestore(userData: string): RestoreOutcome | null {
  const file = join(userData, RESTORE_JOURNAL);
  if (!existsSync(file)) return null;
  const j = readJournal(file);
  if (j) {
    const p = placement(userData, j.keptIn);
    const live = markOf(p.current);
    const wal = markOf(`${p.current}-wal`);
    const shm = markOf(`${p.current}-shm`);
    const copied = existsSync(p.incomingDb);
    // After the swap: the backup's library, with no journal files beside it (step 2 removed the old ones before it
    // went in, and nothing has opened it since).
    if (!copied && sameMark(live, j.incoming) && !wal && !shm) return finished(p, j);
    // Before the swap: the library from before as it was, its journal files as they were, or removed by step 2.
    if (
      copied &&
      sameMark(live, j.library) &&
      (!wal || sameMark(wal, j.wal)) &&
      (!shm || sameMark(shm, j.shm))
    ) {
      if (j.attempts >= FINISH_ATTEMPTS) return putInPlace(p, j, false);
      try {
        writeJournal(file, { ...j, attempts: j.attempts + 1 });
      } catch {
        // Counted or not, this start goes on: the count bounds only starts that are stopped as well.
      }
      return putInPlace(p, j, true);
    }
  }
  try {
    rmSync(file, { force: true });
  } catch {
    // Read again at the next start, and removed then.
  }
  return null;
}

/** A note of the restore's, done with. One that cannot be removed (held on Windows) is taken up at the next start. */
function removeNote(userData: string, name: string): void {
  try {
    rmSync(join(userData, name), { force: true });
  } catch {
    // As said.
  }
}

/**
 * At start: a restore stopped while it was still copying the backup in (alpha.31). The library is as it was, but nobody
 * was told, and what had been copied, gigabytes of media at times, stayed in the data folder for good. It goes now, and
 * the start says so. A kept copy with its note is a finished backup, which a restore that went on needs: it stays.
 */
function stoppedCopying(userData: string): RestoreOutcome | null {
  const file = join(userData, RESTORE_COPYING);
  if (!existsSync(file)) return null;
  let from: string | null = null;
  try {
    const copying = copyingSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    from = copying.from;
    const p = placement(userData, copying.keptIn);
    noteWhatIsKept(p);
    const whole = existsSync(join(p.keptIn, NOTE));
    // The copying was over: only this file could not be removed then (held on Windows). Nothing to tell of.
    if (whole && !existsSync(p.incomingDb)) {
      removeNote(userData, RESTORE_COPYING);
      return null;
    }
    cleanUp(p);
    // Again with that room, when the drive was full.
    noteWhatIsKept(p);
    // With the library taken away since, what was kept of it may be the last of it: it stays.
    if (!whole && existsSync(p.current)) removeSync(p.keptIn);
  } catch {
    // Held (Windows) or not readable: tidying only.
  }
  removeNote(userData, RESTORE_COPYING);
  return {
    restored: false,
    code: 'copy-failed',
    message: `The library was not restored: Drashti was stopped while it was copying the backup in${from === null ? '' : ` (“${from}”)`}. The library is as it was. To restore the backup, choose File › Restore Library… again.`,
  };
}

class BackupDamaged extends Error {}

/** A copy comes as the stick has it: read-only from a disc, which Drashti could not open, or for all to read. */
function copyOwn(from: string, to: string): void {
  copyFileSync(from, to);
  throughLock(() => {
    chmodSync(to, 0o600);
  });
}

/**
 * The same for media, its folders too: read-only, a Mac adds nothing to them, takes nothing away and moves them nowhere,
 * and Windows replaces no such file. Never what a link leads to.
 */
function makeOwn(path: string): void {
  try {
    const found = lstatSync(path);
    if (found.isSymbolicLink()) return;
    if (!(found.mode & 0o200))
      throughLock(() => {
        chmodSync(path, found.mode | 0o200);
      });
    if (found.isDirectory()) for (const name of readdirSync(path)) makeOwn(join(path, name));
  } catch {
    // Not there, or not this user's to change: what cannot go on without it says so.
  }
}

/**
 * The backup's library copied in beside the one in use, and read whole as it stands here: what was read is what is put in
 * place (alpha.31). A kept one (Before restore …) can have a journal beside it, which holds its newest work: it goes into
 * the copy first. A damaged one is refused, unless the person said to try it anyway.
 */
function copyLibraryIn(from: string, incoming: string, anyway: boolean): Pages {
  for (const journal of ['', ...JOURNALS]) removeSync(`${incoming}${journal}`);
  for (const journal of ['', '-wal', '-journal']) {
    const file = join(from, `${LIBRARY_FILE}${journal}`);
    // A journal that is a plain file only, never a link's target.
    if (journal && !itself(file)?.isFile()) continue;
    copyOwn(file, `${incoming}${journal}`);
  }
  const db = new Database(incoming, { fileMustExist: true });
  try {
    db.pragma('journal_mode = DELETE');
  } catch (error) {
    throw isDamage(error) ? new BackupDamaged() : error;
  } finally {
    db.close();
  }
  const pages = readPages(incoming);
  if (pages === 'damaged' && !anyway) throw new BackupDamaged();
  if (pages === 'whole') return pages;
  const mended = new Database(incoming, { fileMustExist: true });
  try {
    mendLibrary(mended);
    searchAnewAtStart(mended);
  } catch {
    // No room for it here (in-order.ts tries once more, and says so), or damaged as it is.
    try {
      indexesAnewAtStart(mended);
    } catch {
      // The next backup finds it again.
    }
  } finally {
    mended.close();
  }
  return pages;
}

/**
 * Locked by the process that restores, and let go of by the system however that process ends. Where Drashti alone dies in
 * the middle, its restore can go on (it hears of nothing until its end, and Windows may leave it running), and two at once
 * would move the same library.
 */
const RESTORE_TURN = 'restore-going-on.lock';
/** Left by a start that waited in vain: the restore it leaves to itself moves nothing any more. */
const RESTORE_LEFT = 'restore-left-to-itself';
/** The turn to restore, waited for up to `ms`: how to let go of it, or null while another process has it. */
export function holdRestore(userData: string, ms: number): (() => void) | null {
  let turn: Database.Database | undefined;
  try {
    turn = new Database(join(userData, RESTORE_TURN), { timeout: ms });
    // Nothing is ever written: no journal beside it.
    turn.pragma('journal_mode = MEMORY');
    turn.exec('BEGIN EXCLUSIVE');
  } catch (error) {
    turn?.close();
    if (errorCode(error)?.startsWith('SQLITE_BUSY')) return null;
  }
  // A lock that cannot be made keeps no restore from being done.
  return () => turn?.close();
}

/** Whether a start has a restore, or a way back from one, to do or to finish: before that, nothing opens the library. */
export const restoreWaits = (userData: string): boolean => {
  if ([REQUEST, RESTORE_JOURNAL, RESTORE_COPYING].some((name) => existsSync(join(userData, name))))
    return true;
  if (readFromBefore(userData) !== null) return true;
  if (!existsSync(join(userData, RESTORE_TURN))) return false;
  const letGo = holdRestore(userData, 0);
  letGo?.();
  return letGo === null;
};

/**
 * applyPendingRestore in a process of its own (backup/worker.ts), once an earlier start's has ended. One whose Drashti has
 * gone stops before it moves anything: so one that still copies after `waitMs` (its drive hangs) is left to itself, and
 * Drashti opens. One that moves the library already reads no other drive, and is waited for to its end.
 */
export function restoreInTurn(
  userData: string,
  options: Parameters<typeof applyPendingRestore>[1],
  waitMs = 30_000,
): RestoreOutcome {
  // Read once: a dead one's number may be another program's later (Windows), so it is not the only thing looked at.
  const asked = process.ppid;
  const left = join(userData, RESTORE_LEFT);
  let letGo = holdRestore(userData, waitMs);
  if (!letGo) {
    // Said first, then looked: that one looks for this once its journal is written, so one of the two sees the other.
    let said = true;
    try {
      writeFileSync(left, '');
    } catch {
      said = false;
    }
    if (!said || existsSync(join(userData, RESTORE_JOURNAL)) || readFromBefore(userData)?.back)
      letGo = holdRestore(userData, 0x7fffffff);
  }
  if (!letGo) {
    takeRequest(userData);
    return {
      restored: false,
      code: 'still-copying',
      message:
        'The library was not restored: an earlier Drashti that stopped is still copying a backup in. The library is as it was. Restart the computer, then choose File › Restore Library… again.',
    };
  }
  // Once the Drashti that asked has gone, or a later start has left this one to itself, it ends as if killed: the next
  // start finishes what it left, or says why not.
  const askedStill = (undo?: () => void) => {
    try {
      if (!existsSync(left)) {
        process.kill(asked, 0);
        return;
      }
    } catch {
      // Gone.
    }
    undo?.();
    process.exit(1);
  };
  try {
    rmSync(left, { force: true, maxRetries: 5, retryDelay: 100 });
    askedStill();
    return applyPendingRestore(userData, { ...options, askedStill });
  } finally {
    letGo();
  }
}

/**
 * At start, before the library opens: carry out a restore that was asked
 * for. The current library (and its media, when the backup brings its own)
 * is kept in Backups/Before restore <date>, then the backup is put in place.
 * One stopped while it was put in place is finished first (L7).
 */
export function applyPendingRestore(
  userData: string,
  options: { schema: number; app: string; now: Date; askedStill?: (undo?: () => void) => void },
): RestoreOutcome {
  // A way back, or a restore stopped while it put the backup in place, goes first (gatekeeper27 L7).
  const stopped = stoppedRollBack(userData, options.now) ?? stoppedRestore(userData);
  const copying = stoppedCopying(userData);
  // Asked once, for this start only, also beside one that goes first: a problem below must not repeat at every start, nor
  // a restore come at some later one, over what was made since.
  const words = takeRequest(userData);
  if (stopped) return stopped;
  // One stopped while it copied is said, unless a restore was asked for since (restoreInTurn left that one to itself).
  // null as words: how one that could not be taken away was marked before.
  if (words === null || words === 'null') return copying ?? { restored: false, code: null, message: null };
  let request: unknown;
  try {
    request = JSON.parse(words);
  } catch {
    // Handled below.
  }
  const asked = requestSchema.safeParse(request);
  if (!asked.success)
    return {
      restored: false,
      code: 'bad-request',
      message: 'The library was not restored: the request to restore could not be read.',
    };
  const { from, anyway = false } = asked.data;
  const check = checkBackup(from, options.schema);
  if (!check.ok)
    return { restored: false, code: check.code, message: `The library was not restored. ${check.message}` };

  const keptIn = freshFolder(join(userData, 'Backups'), `Before restore ${fileStamp(options.now)}`);
  const p = placement(userData, basename(keptIn));
  const { current, mediaDir, incomingDb, incomingMedia, incomingTrimRecords } = p;
  let previousOriginals: OriginalBackupSet | undefined;
  let notKept: LeftOutOriginal[] = [];
  /** The backup holds Trim records, copied in beside the library (gatekeeper27 L9). */
  let bringsTrimRecords = false;
  let journal: Journal;

  // 1. Everything copied in beside the library first: if that fails, the library is as it was.
  try {
    writeFileSync(
      join(userData, RESTORE_COPYING),
      JSON.stringify({ from: basename(from), keptIn: basename(keptIn) }),
    );
    mkdirSync(keptIn, { recursive: true });
    for (const suffix of ['', ...JOURNALS])
      if (existsSync(`${current}${suffix}`))
        copyFileSync(`${current}${suffix}`, join(keptIn, `${LIBRARY_FILE}${suffix}`));
    const pages = copyLibraryIn(from, incomingDb, anyway);
    removeSync(incomingMedia);
    if (check.pool && check.media) {
      // A scheduled backup: the files it lists, from the pool shared by the backups beside it.
      for (const file of check.pool.files) {
        options.askedStill?.();
        // Only a plain file really in the pool: never a link to a file of the computer's (security PATH-2).
        const source = join(check.pool.dir, file);
        if (!realPlace(check.pool.dir, source)?.inside || !lstatSync(source).isFile())
          throw new PoolRefused(check.pool.dir, file);
        mkdirSync(dirname(join(incomingMedia, file)), { recursive: true });
        copyFileSync(source, join(incomingMedia, file));
      }
      mkdirSync(incomingMedia, { recursive: true });
    } else if (check.media)
      // Its files, never its links: a link brought into Media would let the start-up purge, or a picture's
      // route, reach a file outside it (security PATH-1). Left out without a word (B13): Drashti never puts one in a
      // backup, and a backup by hand has no list of its files to say one was needed. A scheduled backup lists each
      // file it needs, so a listed one reached through a link refuses the whole restore instead (poolRefusal).
      cpSync(join(from, MEDIA), incomingMedia, {
        recursive: true,
        filter: (source) => {
          options.askedStill?.();
          return !lstatSync(source).isSymbolicLink();
        },
      });
    if (check.originals) mergeOriginalSetSync(check.originals.root, incomingMedia, check.originals.set);
    // The one in use too: an earlier Drashti may have brought it in from a disc.
    for (const media of [incomingMedia, mediaDir]) makeOwn(media);
    try {
      previousOriginals = originalSet(current);
    } catch {
      // A damaged current DB must not prevent recovery from a good backup; its bytes are kept for diagnosis.
      // An originals-only restore leaves the current Media tree, including every old original, in place.
      previousOriginals = undefined;
    }
    if (!check.media && previousOriginals) {
      // One missing or damaged in the current library never stops restoring a good backup (alpha.15): the
      // others are kept, and the kept copy's note says which it lacks.
      const missing = mergeOriginalSetSync(mediaDir, join(keptIn, MEDIA), previousOriginals, {
        leaveOutBad: true,
      });
      if (missing.length) notKept = namedOriginals(current, missing);
    } else if (check.media && previousOriginals) {
      // The whole media folder goes into the kept copy as it is: its note claims only the originals there
      // (by their size; reading each would hold up the start), and says which it lacks.
      const absent = previousOriginals.files.filter(
        (original) => !originalsPresent(mediaDir, { version: 1, files: [original] }),
      );
      if (absent.length) notKept = namedOriginals(current, absent);
    }
    // A kept copy of a library from before (Before restore …) holds its Trim records: they come back with it, copied
    // as Roll back does, so the copy stays a backup (gatekeeper27 L9). A plain file only, never a link's target. Put
    // in place last, below.
    if (itself(join(from, TRIM_RECORDS_FILE))?.isFile()) {
      copyOwn(join(from, TRIM_RECORDS_FILE), incomingTrimRecords);
      bringsTrimRecords = true;
    }
    // The kept copy's note before anything moves (pairsafe27 PS5): stopped at any step below, the library from before
    // is still live, or a finished backup Drashti restores from. Its media is the Media folder that moves there next.
    const keptOriginals =
      previousOriginals && notKept.length ? heldOriginals(previousOriginals, notKept) : previousOriginals;
    writeFileSync(
      join(keptIn, NOTE),
      noteText({
        app: options.app,
        schema: options.schema,
        createdAt: options.now.toISOString(),
        media: check.media && existsSync(mediaDir),
        ...(keptOriginals ? { originals: keptOriginals } : {}),
        ...(notKept.length ? { originalsLeftOut: notKept } : {}),
      }),
    );
    // The restore's journal last, once all is copied in and the kept copy is a finished backup: from here a stop is
    // finished at the next start (gatekeeper27 L7). What it points to is on the disk itself first (reviewer27's INFO 2):
    // the backup's library copied in, and the kept library and its note. Not the media: after a power cut a file
    // brought in can be missing, and the backup still has it.
    for (const file of [
      incomingDb,
      join(keptIn, LIBRARY_FILE),
      join(keptIn, `${LIBRARY_FILE}-wal`),
      join(keptIn, NOTE),
    ])
      if (existsSync(file)) flush(file);
    const copied = statSync(incomingDb);
    journal = {
      version: 1,
      from: basename(from),
      keptIn: basename(keptIn),
      media: check.media,
      ...(!check.media && check.originals ? { originals: check.originals.set } : {}),
      trimRecords: bringsTrimRecords,
      ...(notKept.length ? { originalsNotKept: notKept.length } : {}),
      ...(pages === 'damaged' ? { damaged: true as const } : {}),
      library: markOf(current),
      wal: markOf(`${current}-wal`),
      shm: markOf(`${current}-shm`),
      incoming: { size: copied.size, mtimeMs: copied.mtimeMs },
      attempts: 0,
    };
    writeJournal(p.journal, journal);
    // After it, before anything moves: a start that found no journal has left this one to itself by now.
    options.askedStill?.(() => {
      removeJournal(p);
    });
  } catch (error) {
    cleanUp(p);
    try {
      removeSync(keptIn);
    } catch {
      // Tidying too (reviewer27's SHOULD-1): left without its note, as a stop in step 1 leaves it, it is never
      // offered as a backup, and the answer keeps its own reason.
    }
    removeNote(userData, RESTORE_COPYING);
    if (error instanceof BackupDamaged)
      return {
        restored: false,
        code: 'unreadable',
        message: `The library was not restored. ${BACKUP_DAMAGED}`,
      };
    return {
      restored: false,
      code: 'copy-failed',
      message:
        // Only the backup's own originals can be damaged here: the current library's are left out instead.
        errorCode(error) === ORIGINAL_DAMAGED
          ? 'The library was not restored: an original document in that backup (a PDF or PowerPoint file kept for editing) is damaged, so the backup cannot be restored whole. The library is as it was: choose another backup to restore.'
          : `The library was not restored: ${reason(error)}.`,
    };
  }

  removeNote(userData, RESTORE_COPYING);
  return putInPlace(p, journal, true);
}

/** The library from before a restore, copied beside the restored one: whole there before anything moves (alpha.31). */
const BESIDE = '.from-before';

function dropBeside(userData: string): void {
  const beside = ['', ...JOURNALS].map((suffix) => `${LIBRARY_FILE}${BESIDE}${suffix}`);
  for (const name of [...beside, `${FROM_BEFORE}.tmp`])
    try {
      rmSync(join(userData, name), { force: true });
    } catch {
      // Held (Windows): the next start removes it.
    }
}

/**
 * The library in place out, and the one from before in from beside it. Each time the journals first and the library last:
 * while a library is there under its own name, all that goes with it is. A move refused takes back those before it.
 */
function swapBack(userData: string, failedIn: string): void {
  const current = join(userData, LIBRARY_FILE);
  const beside = `${current}${BESIDE}`;
  const last = [...JOURNALS, ''];
  const moved: [from: string, to: string][] = [];
  const move = (from: string, to: string) => {
    if (!existsSync(from)) return;
    renameThroughLock(from, to);
    moved.push([from, to]);
  };
  // Gone in already, at the start that was stopped.
  if (!existsSync(beside)) return;
  try {
    // With the library itself out, the journals there are those of the one from before.
    if (existsSync(current))
      for (const suffix of last) move(`${current}${suffix}`, join(failedIn, `${LIBRARY_FILE}${suffix}`));
    for (const suffix of last) move(`${beside}${suffix}`, `${current}${suffix}`);
  } catch (error) {
    for (const [from, to] of moved.reverse())
      try {
        renameThroughLock(to, from);
      } catch {
        // The others still go back; a library not there is put in by the next start.
      }
    throw error;
  }
}

/** What goes with the library from before, once it is in place: each step does nothing when it is done already. */
function restBack(userData: string, kept: string, failedIn: string, out: readonly string[]): void {
  const mediaDir = join(userData, MEDIA);
  // Upgrade copies made while trying to open the restored library go with it; the old ones come back.
  for (const name of out)
    if (existsSync(join(userData, name)) && !existsSync(join(failedIn, name)))
      renameThroughLock(join(userData, name), join(failedIn, name));
  for (const name of upgradeCopies(kept)) renameThroughLock(join(kept, name), join(userData, name));
  const keptNote = readNote(kept);
  if (existsSync(join(kept, MEDIA)) && (!keptNote?.originals || keptNote.media)) {
    const failedMedia = join(failedIn, MEDIA);
    if (existsSync(mediaDir)) moveMedia(mediaDir, failedMedia);
    try {
      moveMedia(join(kept, MEDIA), mediaDir);
    } catch (error) {
      // Better the restored one's than none.
      if (existsSync(failedMedia)) moveMedia(failedMedia, mediaDir);
      throw error;
    }
  }
  if (keptNote?.originals && !keptNote.media)
    mergeOriginalSetSync(join(kept, MEDIA), mediaDir, keptNote.originals);
  // Copied, not moved: the kept folder stays a backup of the library from before.
  const keptTrimRecords = join(kept, TRIM_RECORDS_FILE);
  if (existsSync(keptTrimRecords)) copyFileSync(keptTrimRecords, join(userData, TRIM_RECORDS_FILE));
  if (!keptNote) return;
  // Beside, then renamed: on a full drive the folder keeps the note that makes it a backup.
  const note = join(kept, NOTE);
  writeFileSync(
    `${note}.tmp`,
    noteText({ ...keptNote, media: keptNote.originals ? keptNote.media : existsSync(join(kept, MEDIA)) }),
  );
  renameThroughLock(`${note}.tmp`, note);
}

export type RollBackOutcome =
  | {
      ok: true;
      failedIn: string;
      /** The library is back, and something that goes with it (its media) is not: why, for the operator. */
      but?: string;
    }
  | { ok: false; message: string };

/** From the copy beside, which is whole, on: at once, or at the next start when Drashti was stopped here. */
function goBack(userData: string, keptIn: string, back: NonNullable<FromBefore['back']>): RollBackOutcome {
  const kept = join(userData, 'Backups', keptIn);
  const failedIn = join(userData, 'Backups', back.failedIn);
  try {
    mkdirSync(failedIn, { recursive: true });
    swapBack(userData, failedIn);
  } catch (error) {
    // With no library there, the copy beside stays, and what says so: the next start puts it in.
    if (existsSync(join(userData, LIBRARY_FILE))) dropBack(userData);
    return { ok: false, message: notBack(error, keptIn) };
  }
  let but: string | undefined;
  try {
    restBack(userData, kept, failedIn, back.out);
  } catch (error) {
    but = `Its media could not all be put back (${reason(error)}): what is missing is in Backups/${keptIn} in Drashti’s data folder.`;
  }
  try {
    restoreSettled(userData);
  } catch {
    // Read again by the next start, which finds all of it done.
  }
  return { ok: true, failedIn: back.failedIn, ...(but ? { but } : {}) };
}

const notBack = (error: unknown, keptIn: string) =>
  `The library from before the restore could not be put back (${reason(error)}), so the restored one is still in use. The one from before is kept in Backups/${keptIn} in Drashti’s data folder.`;

/** Not going back after all: the restored library is in place, and the restore as it was. */
function dropBack(userData: string): void {
  const before = readFromBefore(userData);
  if (!before) return;
  try {
    // Noted before the copy goes: a start that finds the way back noted and no copy takes it for done.
    writeJournal(join(userData, FROM_BEFORE), { ...before, back: undefined });
  } catch {
    // No room for it: the next start tries the way back again.
    return;
  }
  dropBeside(userData);
}

/**
 * After a restore whose library will not open, or stops the start: put back the library (and the media, when the restore
 * swapped it) kept in Backups/<keptIn>. The restored copy that failed goes to Backups/Failed restore <date>, for
 * diagnosis; the backup it came from is untouched. The kept folder stays a finished backup. Refused or stopped anywhere
 * (alpha.31), there is one whole library at the next start: never none, which a start would take for a new Drashti.
 */
export function rollBackRestore(userData: string, keptIn: string, options: { now: Date }): RollBackOutcome {
  const kept = join(userData, 'Backups', keptIn);
  const current = join(userData, LIBRARY_FILE);
  if (!existsSync(join(kept, LIBRARY_FILE)))
    return { ok: false, message: `The library from before the restore is not in Backups/${keptIn}.` };
  // Noted already, and the copy whole beside: on from there. Dropped first, a start would take the way back for done.
  const noted = readFromBefore(userData);
  if (noted?.back && noted.keptIn === keptIn && existsSync(`${current}${BESIDE}`))
    return goBack(userData, keptIn, noted.back);
  const back = {
    failedIn: basename(freshFolder(join(userData, 'Backups'), `Failed restore ${fileStamp(options.now)}`)),
    out: upgradeCopies(userData),
  };
  const before = noted ?? { from: keptIn, keptIn, media: false };
  try {
    dropBeside(userData);
    for (const suffix of [...JOURNALS, '']) {
      const file = join(kept, `${LIBRARY_FILE}${suffix}`);
      if (!existsSync(file)) continue;
      copyOwn(file, `${current}${BESIDE}${suffix}`);
      flush(`${current}${BESIDE}${suffix}`);
    }
    writeJournal(join(userData, FROM_BEFORE), { ...before, keptIn, back });
  } catch (error) {
    dropBeside(userData);
    return { ok: false, message: notBack(error, keptIn) };
  }
  return goBack(userData, keptIn, back);
}

/**
 * At start, before anything opens the library: a way back that was stopped goes on; and with no library there at all
 * after a restore, the one from before goes in (alpha.31). A copy beside that no way back is waiting for goes: it must
 * never be taken for the library later.
 */
function stoppedRollBack(userData: string, now: Date): RestoreOutcome | null {
  const before = readFromBefore(userData);
  const there = existsSync(join(userData, LIBRARY_FILE));
  const beside = existsSync(join(userData, `${LIBRARY_FILE}${BESIDE}`));
  // Its copy gone with the library there: all but the rest of it was done, or it was given up.
  if (!before || (there && !before.back)) {
    if (there || before) dropBeside(userData);
    return null;
  }
  // A restore stopped in its swap has its own journal, and its own way on.
  if (!before.back && existsSync(join(userData, RESTORE_JOURNAL))) return null;
  const done =
    before.back && (beside || there)
      ? goBack(userData, before.keptIn, before.back)
      : rollBackRestore(userData, before.keptIn, { now });
  // Not back, and the restored library in place: this start is the restoring one still.
  if (!done.ok)
    return restoreNotShown(userData) ?? { restored: false, code: 'put-back', message: done.message };
  return {
    restored: false,
    code: 'put-back',
    message: `The library restored from “${before.from}” could not be used, so Drashti put back the one from before the restore. The backup itself is unchanged; the copy that failed is in Drashti’s data folder, in Backups/${done.failedIn}.${done.but ? ` ${done.but}` : ''}`,
  };
}

/** Whether two paths are on the same disk (so a backup there takes room from the library's own disk). */
export function sameDisk(a: string, b: string): boolean {
  try {
    return statSync(a).dev === statSync(b).dev;
  } catch {
    return false;
  }
}
