import type Database from 'better-sqlite3';

/*
 * For tests only: every table of a library, each row as text, so a library before and after an upgrade can be
 * compared whole. Read through the columns the earlier library had, so a column a later migration adds is not
 * taken for a change, while a column or table taken away, or a row lost or changed, is.
 */

export interface TableRows {
  columns: string[];
  /** Each row as JSON, sorted, so the order rows happen to be stored in does not count. */
  rows: string[];
}

export type LibrarySnapshot = Map<string, TableRows>;

const quoted = (name: string) => `"${name.replace(/"/gu, '""')}"`;

/** The rows of one table, read through the given columns. */
export function rowsOf(db: Database.Database, table: string, columns: readonly string[]): string[] {
  return (
    db
      .prepare(`SELECT ${columns.map(quoted).join(', ')} FROM ${quoted(table)}`)
      .raw()
      .all() as unknown[][]
  )
    .map((row) => JSON.stringify(row))
    .sort();
}

/** Every table (SQLite's own aside), with its columns and rows. */
export function librarySnapshot(db: Database.Database): LibrarySnapshot {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .pluck()
    .all() as string[];
  const out: LibrarySnapshot = new Map();
  for (const table of tables) {
    const columns = db.prepare('SELECT name FROM pragma_table_info(?)').pluck().all(table) as string[];
    out.set(table, { columns, rows: rowsOf(db, table, columns) });
  }
  return out;
}

/**
 * How a library now differs from one taken before, table by table, read through the earlier columns: the tables
 * that went, and the tables whose rows changed (with the rows lost and the rows added). Empty when every earlier
 * row is there as it was and nothing was added to an earlier table.
 */
export function changedSince(
  db: Database.Database,
  before: LibrarySnapshot,
): { gone: string[]; changed: Record<string, { lost: string[]; added: string[] }> } {
  const now = new Set(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[],
  );
  const gone: string[] = [];
  const changed: Record<string, { lost: string[]; added: string[] }> = {};
  for (const [table, was] of before) {
    if (!now.has(table)) {
      gone.push(table);
      continue;
    }
    const rows = rowsOf(db, table, was.columns);
    const lost = was.rows.filter((r) => !rows.includes(r));
    const added = rows.filter((r) => !was.rows.includes(r));
    if (lost.length > 0 || added.length > 0) changed[table] = { lost, added };
  }
  return { gone, changed };
}
