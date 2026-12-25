import { randomUUID } from 'node:crypto';
import type { StageLayout, StageLayoutDefinition } from '../../../shared/stage/stage-layouts';
import { stageLayoutDefinitionSchema } from '../../../shared/stage/stage-layouts';
import type { Db } from '../base/database';
import { copyFinder } from '../../convert/plan/relink';
import { resolveMediaRepoint } from '../../library/media/media-repoints';

/*
 * Stage layouts made in Drashti (migration 21): a name, a place in the list,
 * and the boxes and background as JSON. A definition that does not read is
 * shown as an empty black layout, never an error on the stage.
 */

interface Row {
  id: string;
  name: string;
  definition: string;
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

function parse(row: Row): StageLayout {
  let raw: unknown = null;
  try {
    raw = JSON.parse(row.definition);
  } catch {
    // An empty layout.
  }
  const def = stageLayoutDefinitionSchema.safeParse(raw);
  return {
    id: row.id,
    name: row.name,
    background: def.success ? def.data.background : '#000000',
    ...(def.success && def.data.backgroundMedia ? { backgroundMedia: def.data.backgroundMedia } : {}),
    boxes: def.success ? def.data.boxes : [],
  };
}

export class StageLayoutRepo {
  constructor(private readonly db: Db) {}

  /** New backgrounds come from playable, listed Media rows, never a file path supplied by a window. */
  canUseBackground(mediaId: string, kind: 'image' | 'video'): boolean {
    return (
      this.db
        .prepare(
          `SELECT 1 FROM media WHERE id = ? AND kind = ? AND listed = 1 AND deleted_at IS NULL
            AND missing = 0 AND path <> '' AND (playable IS NULL OR playable = 1)`,
        )
        .get(mediaId, kind) !== undefined
    );
  }

  /** Only the service's previously owned ids may use session aliases; a changed kind never becomes its background. */
  resolveOwnedBackground(mediaId: string, kind: 'image' | 'video'): string {
    const target = copyFinder(this.db)(resolveMediaRepoint(this.db, mediaId));
    return this.canUseBackground(target, kind) ? target : mediaId;
  }

  list(): StageLayout[] {
    return (
      this.db
        .prepare('SELECT id, name, definition FROM stage_layouts ORDER BY position, rowid')
        .all() as Row[]
    ).map(parse);
  }

  get(id: string): StageLayout | null {
    const row = this.db.prepare('SELECT id, name, definition FROM stage_layouts WHERE id = ?').get(id) as
      Row | undefined;
    return row ? parse(row) : null;
  }

  /** A new layout at the end of the list. */
  create(name: string, def: StageLayoutDefinition): string {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO stage_layouts (id, name, definition, source_kind, position)
         VALUES (?, ?, ?, 'drashti', (SELECT COALESCE(MAX(position), -1) + 1 FROM stage_layouts))`,
      )
      .run(id, name, JSON.stringify(def));
    return id;
  }

  save(id: string, name: string, def: StageLayoutDefinition): boolean {
    return (
      this.db
        .prepare(`UPDATE stage_layouts SET name = ?, definition = ?, updated_at = ${NOW} WHERE id = ?`)
        .run(name, JSON.stringify(def), id).changes > 0
    );
  }

  /** Its name only (Session 55: Rename…), its boxes as they are. */
  rename(id: string, name: string): boolean {
    return (
      this.db.prepare(`UPDATE stage_layouts SET name = ?, updated_at = ${NOW} WHERE id = ?`).run(name, id)
        .changes > 0
    );
  }

  remove(id: string): boolean {
    return this.db.prepare('DELETE FROM stage_layouts WHERE id = ?').run(id).changes > 0;
  }

  /** Its place in the list (0 first), or -1 when there is none of that id. */
  placeOf(id: string): number {
    return this.list().findIndex((l) => l.id === id);
  }

  /**
   * One removed put back as it was (Session 55: Undo of Delete), with its own id, at this place in the list (0
   * first; past the end, last). False when one of that id is there already.
   */
  restore(layout: StageLayout, at: number): boolean {
    return this.db.transaction(() => {
      if (this.get(layout.id)) return false;
      const ids = this.list().map((l) => l.id);
      ids.splice(Math.max(0, Math.min(at, ids.length)), 0, layout.id);
      this.db
        .prepare(
          `INSERT INTO stage_layouts (id, name, definition, source_kind, position) VALUES (?, ?, ?, 'drashti', 0)`,
        )
        .run(
          layout.id,
          layout.name,
          JSON.stringify({
            background: layout.background,
            ...(layout.backgroundMedia ? { backgroundMedia: layout.backgroundMedia } : {}),
            boxes: layout.boxes,
          } satisfies StageLayoutDefinition),
        );
      const place = this.db.prepare('UPDATE stage_layouts SET position = ? WHERE id = ?');
      ids.forEach((id, i) => place.run(i, id));
      return true;
    })();
  }
}
