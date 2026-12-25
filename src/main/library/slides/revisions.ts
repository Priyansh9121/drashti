import { randomUUID } from 'node:crypto';
import type { ContentRows } from '../../db/library/content';
import { cuePropsRenamed } from '../../db/show/input-renames';

/**
 * Copies of presentations' content from before a change (edited words, a
 * theme), for Undo. Kept in memory for this run of Drashti, as the Undo
 * list itself is; the oldest go first.
 */
export class Revisions {
  private readonly kept = new Map<string, ContentRows[]>();

  constructor(private readonly limit = 40) {}

  /** Keep copies (one change can cover several presentations); returns the id Undo uses. */
  keep(rows: ContentRows[]): string {
    const id = randomUUID();
    this.kept.set(id, rows);
    while (this.kept.size > this.limit) {
      const oldest = this.kept.keys().next().value;
      if (oldest === undefined) break;
      this.kept.delete(oldest);
    }
    return id;
  }

  /**
   * The presentations a change kept covers, without using it up (Session 56: Simple Mode's lock lets its Undo through
   * only for presentations a playlist holds); null when it is not kept (used up, or the oldest gone).
   */
  covers(id: string): string[] | null {
    return this.kept.get(id)?.map((rows) => rows.presentationId) ?? null;
  }

  /** The copies, once: used up as they are read. */
  take(id: string): ContentRows[] | null {
    const rows = this.kept.get(id) ?? null;
    this.kept.delete(id);
    return rows;
  }

  /**
   * The copies, put back by `restore`, then used up (pairsafe27 PS7; Undo's way): a restore that throws (a full
   * drive) leaves them kept, so Undo can try again. Null when they are not kept (used up, or the oldest gone).
   */
  use<T>(id: string, restore: (rows: ContentRows[]) => T): T | null {
    const rows = this.kept.get(id);
    if (rows === undefined) return null;
    const done = restore(rows);
    this.kept.delete(id);
    return done;
  }

  /**
   * A video input renamed in Media (Session 52; ../db/input-renames.ts): the copies' slides name it by its new name
   * too, as the library's do now, so undoing a change made before never puts its old name back.
   */
  carryInput(from: string, to: string): void {
    for (const [id, copies] of this.kept)
      this.kept.set(
        id,
        copies.map((rows) => ({
          ...rows,
          cues: rows.cues.map((c) => {
            const props = cuePropsRenamed({ kind: c.kind, mediaId: c.media_id, props: c.props }, from, to);
            return props === null ? c : { ...c, props };
          }),
        })),
      );
  }
}
