import Database from 'better-sqlite3';
import { statSync } from 'node:fs';
import { dirname } from 'node:path';
import { diskFreeBytes } from '../../logs/disk-free';
import { errorCode } from '../../plain-errors';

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
  /fts5|^wrong # of entries in index |^row \d+ (?:missing|values differ) from index |^rowid not at end-of-record for row \d+ of index |^non-unique entry in index |^Freelist: size is \d+ but should be \d+$/iu;

export const isDamage = (error: unknown): boolean =>
  /^SQLITE_(?:CORRUPT|NOTADB)/u.test(errorCode(error) ?? '');

/**
 * SQLite's quick check of every page (60 ms for 56 MB on this computer's own disk, far more on a stick), judged line by
 * line: a real fault of a page comes before the harmless ones. A file that cannot be read at all (a drive pulled out, a
 * file held) is thrown on: that is no damage. `readonly` for a file that is not this backup's own to tidy.
 */
export function readPages(file: string, options: { readonly?: boolean } = {}): Pages {
  let db: Database.Database | undefined;
  try {
    db = new Database(file, { fileMustExist: true, ...options });
    const look = (check: string) =>
      (db?.pragma(check) as Record<string, string>[])
        .flatMap((row) => Object.values(row).join('\n').split('\n'))
        .filter((line) => !HARMLESS.test(line));
    const wrong = look('quick_check(100)');
    // It passes over an index of some rows only (the song list's): its table is looked at row by row (alpha.31).
    const some =
      "SELECT DISTINCT t.name FROM sqlite_master t, pragma_index_list(t.name) i WHERE t.type = 'table' AND i.partial";
    if (wrong.length === 0)
      for (const table of db.prepare(some).pluck().all())
        wrong.push(...look(`integrity_check("${String(table)}")`));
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
