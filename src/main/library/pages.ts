import Database from 'better-sqlite3';
import { statSync } from 'node:fs';
import { dirname } from 'node:path';
import { diskFreeBytes } from '../import/media-store';

/*
 * Whether a library file is whole: the one judge for every backup and every restore (alpha.31). Two that did not say the
 * same of the same file could send a person round in a circle: "put back the last backup", which held the same fault.
 */

/** `indexes`: all is there but an index that is made from the rest, or the count of the free pages: see `mendLibrary`. */
export type Pages = 'whole' | 'indexes' | 'damaged';

/** Room no page uses, or a row from before a rule: nothing is missing. */
const HARMLESS =
  /^(?:ok|\*\*\* in database .*|Page \d+(?::| is) never used|[\w-]+ value in .+|CHECK constraint failed in .+)$/u;
const INDEXES =
  /fts5|^wrong # of entries in index |^row \d+ missing from index |^non-unique entry in index |^Freelist: size is \d+ but should be \d+$/iu;

export const isDamage = (error: unknown): boolean =>
  error instanceof Error &&
  'code' in error &&
  typeof error.code === 'string' &&
  /^SQLITE_(?:CORRUPT|NOTADB)/u.test(error.code);

/**
 * SQLite's quick check of every page (60 ms for 56 MB on this computer's own disk, far more on a stick), judged line by
 * line: a real fault of a page comes before the harmless ones. A file that cannot be read at all (a drive pulled out, a
 * file held) is thrown on: that is no damage. `readonly` for a file that is not this backup's own to tidy.
 */
export function readPages(file: string, options: { readonly?: boolean } = {}): Pages {
  let db: Database.Database | undefined;
  try {
    db = new Database(file, { fileMustExist: true, ...options });
    const wrong = (db.pragma('quick_check(100)') as { quick_check: string }[])
      .flatMap((row) => row.quick_check.split('\n'))
      .filter((line) => !HARMLESS.test(line));
    if (wrong.length === 0) return 'whole';
    return wrong.every((line) => INDEXES.test(line)) ? 'indexes' : 'damaged';
  } catch (error) {
    if (isDamage(error)) return 'damaged';
    throw error;
  } finally {
    db?.close();
  }
}

/**
 * What `indexes` found, mended, search's own index apart: the free pages counted anew first, as with one too many counted
 * every later write can fail, then SQLite's indexes. It needs the library's size twice over for a while, so with less room
 * than that it does not begin (SQLITE_FULL), and the library is as it was.
 */
export function mendLibrary(db: Database.Database, freeBytes = diskFreeBytes): void {
  if (freeBytes(dirname(db.name)) < 3 * statSync(db.name).size)
    throw Object.assign(new Error('No room to mend the library'), { code: 'SQLITE_FULL' });
  db.exec('VACUUM');
  db.exec('REINDEX');
  // The room its journal took, given back.
  db.pragma('wal_checkpoint(TRUNCATE)');
}
