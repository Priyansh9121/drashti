import type { MediaSummary } from '../../../shared/playlists/playlists';
import { nowInLibrary } from '../../library/media/media-repoints';
import type { Db } from '../base/database';

/*
 * A media row whose file plays from where it lies while Drashti copies it (alpha.33): there (missing = 0), but with no
 * path and no sha256 until its own copy is in. No other row looks so: a missing file has missing = 1, a deleted one's
 * freed file keeps its sha256.
 */
export const COMING = "missing = 0 AND path = '' AND sha256 IS NULL";

/** In the media folder: clones and stills of files not in the library yet, not library content. */
export const COMING_DIR = '.coming';

export interface ComingRow {
  id: string;
  name: string;
  kind: MediaSummary['kind'];
  source: string;
  bytes: number;
  deleted: boolean;
}

export interface NewComing {
  id: string;
  name: string;
  kind: MediaSummary['kind'];
  source: string;
  bytes: number;
  playable: boolean | null;
  format: string;
}

export class ComingRepo {
  constructor(private readonly db: Db) {}

  add(rows: readonly NewComing[]): void {
    const insert = this.db.prepare(
      `INSERT INTO media (id, kind, name, path, bytes, playable, format, source_kind, source_path, source_imported_at, listed)
       VALUES (?, ?, ?, '', ?, ?, ?, 'media', ?, ?, 1)`,
    );
    const now = new Date().toISOString();
    for (const r of rows)
      insert.run(
        r.id,
        r.kind,
        r.name,
        r.bytes,
        r.playable === null ? null : r.playable ? 1 : 0,
        r.format,
        r.source,
        now,
      );
  }

  all(): ComingRow[] {
    const rows = this.db
      .prepare(
        `SELECT id, name, kind, source_path AS source, COALESCE(bytes, 0) AS bytes, deleted_at IS NOT NULL AS deleted
           FROM media WHERE ${COMING} AND source_path IS NOT NULL ORDER BY rowid`,
      )
      .all() as (Omit<ComingRow, 'deleted'> & { deleted: number })[];
    return rows.map((r) => ({ ...r, deleted: r.deleted === 1 }));
  }

  /** Where a row stands: in the library ('in', with its sha256; merged there too), still coming, its file away, or gone. */
  state(id: string): { is: 'in'; sha256: string } | { is: 'coming' | 'away' | 'gone' } {
    const row = this.db
      .prepare('SELECT path, sha256, missing FROM media WHERE id = ?')
      .get(nowInLibrary(this.db)(id)) as { path: string; sha256: string | null; missing: number } | undefined;
    if (!row) return { is: 'gone' };
    if (row.path !== '' && row.sha256 !== null) return { is: 'in', sha256: row.sha256 };
    return { is: row.missing === 1 ? 'away' : 'coming' };
  }

  /** Its file is not there now (true), or is again: only a row that never had its own copy. */
  away(id: string, on: boolean): void {
    this.db
      .prepare("UPDATE media SET missing = ? WHERE id = ? AND path = '' AND sha256 IS NULL")
      .run(on ? 1 : 0, id);
  }

  /** Given again, as another file of the same name: the row it has is that one's. */
  renew(id: string, bytes: number): void {
    this.db
      .prepare("UPDATE media SET missing = 0, bytes = ? WHERE id = ? AND path = '' AND sha256 IS NULL")
      .run(bytes, id);
  }

  /** Nothing Drashti can read is in it. */
  unreadable(id: string, format: string): void {
    this.db.prepare(`UPDATE media SET playable = 0, format = ? WHERE id = ? AND ${COMING}`).run(format, id);
  }

  /** Cancelled before its copy was in: the row goes, and its places in playlists with it. */
  drop(ids: readonly string[]): void {
    const drop = this.db.prepare("DELETE FROM media WHERE id = ? AND path = '' AND sha256 IS NULL");
    for (const id of ids) drop.run(id);
  }

  /**
   * The row this very file has from an earlier import: same place and size, not changed since, its copy there, and not
   * converted since. It is the one the import will find too.
   */
  known(source: string, bytes: number, mtimeMs: number): string | null {
    const row = this.db
      .prepare(
        `SELECT m.id, m.source_imported_at AS at FROM media m
          WHERE m.source_kind = 'media' AND m.source_path = ? AND m.bytes = ? AND m.path <> '' AND m.missing = 0
            AND m.sha256 IS NOT NULL AND m.deleted_at IS NULL AND m.listed = 1
            AND NOT EXISTS (SELECT 1 FROM media_conversions c WHERE c.original_id = m.id AND c.undone_at IS NULL)
          ORDER BY m.rowid DESC LIMIT 1`,
      )
      .get(source, bytes) as { id: string; at: string | null } | undefined;
    return row?.at && Date.parse(row.at) >= Math.floor(mtimeMs) ? row.id : null;
  }
}
