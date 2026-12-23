import Database from 'better-sqlite3';

/*
 * Whether a library file is whole: the one judge for every backup and every restore (alpha.31). Two that did not say the
 * same of the same file could send a person round in a circle: "put back the last backup", which held the same fault.
 */

/** `indexes`: all is there but an index that is made from the rest, and is made again at the next start. */
export type Pages = 'whole' | 'indexes' | 'damaged';

/** Room no page uses, or a row from before a rule: nothing is missing. */
const HARMLESS =
  /^(?:ok|\*\*\* in database .*|Page \d+(?::| is) never used|Freelist: size is \d+ but should be \d+|[\w-]+ value in .+|CHECK constraint failed in .+)$/u;
const INDEXES =
  /fts5|^wrong # of entries in index |^row \d+ missing from index |^non-unique entry in index /iu;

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
