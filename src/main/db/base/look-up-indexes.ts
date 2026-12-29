import { setImmediate } from 'node:timers/promises';
import { type Db, withoutWaiting } from './database';

/*
 * Indexes for rows looked up by the row they point at (alpha.33). SQLite does so itself for each parent row deleted, so
 * without one a presentation gone for good, or an edit saved, read every playlist's rows and every presentation once
 * for each of its arrangements. They are no migration: an older Drashti still opens the library, and keeps them up to
 * date. The deleting of old presentations makes those it needs (PresentationRepo.purgeRemoved); the rest come in a
 * quiet moment after a start, one a turn. A table made anew by a migration gets its own again the same way.
 * Each is here because its plan is used: look-up-indexes.test.ts.
 */
const INDEXES = {
  playlist_items_by_presentation: 'playlist_items(presentation_id) WHERE presentation_id IS NOT NULL',
  playlist_items_by_arrangement: 'playlist_items(arrangement_id) WHERE arrangement_id IS NOT NULL',
  presentations_by_arrangement:
    'presentations(selected_arrangement_id) WHERE selected_arrangement_id IS NOT NULL',
  arrangement_groups_by_group: 'arrangement_groups(group_id)',
  playlist_items_by_media: 'playlist_items(media_id) WHERE media_id IS NOT NULL',
  elements_by_media: "elements(json_extract(props, '$.mediaId')) WHERE kind IN ('image', 'video')",
  slides_designed: 'slides(group_id) WHERE editor_design IS NOT NULL',
};
type Name = keyof typeof INDEXES;

const make = (db: Db, name: Name) => db.exec(`CREATE INDEX IF NOT EXISTS ${name} ON ${INDEXES[name]}`);

/** Those a presentation's deleting looks its own rows up by. */
export function indexesToDelete(db: Db): void {
  make(db, 'playlist_items_by_presentation');
  make(db, 'playlist_items_by_arrangement');
  make(db, 'presentations_by_arrangement');
  make(db, 'arrangement_groups_by_group');
}

/** All of them, one a turn while `quiet` holds. With no room, or an import writing, the next start goes on. */
export async function indexesWhileQuiet(db: Db, quiet: () => boolean): Promise<void> {
  for (const name of Object.keys(INDEXES) as Name[]) {
    await setImmediate();
    if (!quiet() || !db.open) return;
    withoutWaiting(db, () => make(db, name));
  }
}
