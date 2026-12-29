import type { Db } from '../../db/base/database';

/*
 * A media row deleted by the operator and added again is a fresh item (alpha.33, the owner: "why is the video still
 * under trim when i removed it?"). Its id stays, as there is one row for one file's bytes and slides, decks, wallpapers
 * and themes still point at it: they find it again. What a person had set on it goes. MediaRemoval keeps what goes
 * (asItWas) for the deletion's own Undo.
 */

/** What a person set on a file or a run left with it, back to how a new row has it. Its bytes' own facts stay. */
const FRESH = {
  markers: null,
  look: null,
  playback: null,
  even_loudness: 1,
  caption_choice: null,
  play_count: 0,
  last_played_at: null,
  resume_ms: null,
  resume_at: null,
  dropped_at: null,
  from_device: null,
  video_edit: null,
  video_edit_copy_id: null,
  video_edit_error: null,
  video_edit_thumbnail: null,
} as const;

/** Where it came from, and its name. */
const ORIGIN = ['name', 'listed', 'source_kind', 'source_path', 'source_ref', 'source_imported_at'] as const;

/** Rows of other tables that belong to the file: its captions, the cut it is, and the rows of it whose trim was Reset. */
const OWN_ROWS = [
  { table: 'video_caption_tracks', key: 'media_id' },
  { table: 'trimmed_videos', key: 'media_id' },
  { table: 'playlist_trim_resets', key: 'original_id' },
] as const;

type Row = Record<string, unknown>;

export interface AsItWas {
  id: string;
  /** When it was deleted (its row's deleted_at). */
  stamp: string;
  columns: Row;
  /** Its saved video edit was ready to play. */
  editReady: boolean;
  /** In OWN_ROWS' order. */
  rows: Row[][];
}

/** Reads media rows as they are, just before each is deleted. */
export function asItWas(db: Db): (id: string, stamp: string) => AsItWas | null {
  const columns = db.prepare(
    `SELECT ${[...ORIGIN, ...Object.keys(FRESH)].join(', ')},
            video_edit_revision = video_edit_ready_revision AS ready FROM media WHERE id = ?`,
  );
  const rows = OWN_ROWS.map(({ table, key }) => db.prepare(`SELECT * FROM ${table} WHERE ${key} = ?`));
  return (id, stamp) => {
    const row = columns.get(id) as (Row & { ready: number }) | undefined;
    if (!row) return null;
    const { ready, ...kept } = row;
    return { id, stamp, columns: kept, editReady: ready === 1, rows: rows.map((r) => r.all(id) as Row[]) };
  };
}

/** Sets columns of a row. Its edit gets a revision of its own, so no copy still being made for another one is taken. */
function set(db: Db, id: string, columns: Row, editReady: boolean): void {
  // First: the markers' own trigger forgets the Resets of rows whose start or end moved.
  db.prepare(
    `UPDATE media SET ${Object.keys(columns)
      .map((name) => `${name} = @${name}`)
      .join(', ')},
       video_edit_revision = video_edit_revision + 1,
       video_edit_ready_revision = CASE WHEN @editReady THEN video_edit_revision + 1 ELSE -1 END,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = @id`,
  ).run({ ...columns, id, editReady: editReady ? 1 : 0 });
  for (const { table, key } of OWN_ROWS) db.prepare(`DELETE FROM ${table} WHERE ${key} = ?`).run(id);
}

/** A row back in the library as a new one: nothing set on it, and `origin` where the operator added it. */
export function makeFresh(
  db: Db,
  id: string,
  origin?: { name: string; kind: string; path: string | null; ref: string | null },
): void {
  db.transaction(() => {
    set(
      db,
      id,
      origin
        ? {
            ...FRESH,
            name: origin.name,
            source_kind: origin.kind,
            source_path: origin.path,
            source_ref: origin.ref,
            source_imported_at: new Date().toISOString(),
          }
        : FRESH,
      true,
    );
  })();
}

/** Undo of a deletion whose file was added again since: the row as it was. */
export function putBack(db: Db, was: AsItWas): void {
  db.transaction(() => {
    set(db, was.id, was.columns, was.editReady);
    OWN_ROWS.forEach(({ table }, n) => {
      for (const row of was.rows[n] ?? []) {
        const names = Object.keys(row);
        db.prepare(
          `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map((name) => `@${name}`).join(', ')})`,
        ).run(row);
      }
    });
  })();
}

/** A media row's name, and its playlist rows that had the old one: a row given a label of its own keeps it. */
export function renameMedia(db: Db, id: string, was: string, name: string): void {
  db.prepare('UPDATE media SET name = ? WHERE id = ?').run(name, id);
  db.prepare(
    'UPDATE playlist_items SET label = ? WHERE media_id = ? AND label = ? AND deleted_at IS NULL',
  ).run(name, id, was);
}
