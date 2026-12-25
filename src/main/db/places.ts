import type { Db } from './base/database';

/**
 * Where a removed row stood in its list (these list by rowid), so that Undo puts it back there (alpha.31). Kept until
 * Drashti closes, as Undo is.
 */
export class Places {
  private readonly was = new Map<string, number>();

  constructor(
    private readonly db: Db,
    private readonly table: 'timers' | 'messages',
  ) {}

  /** Removes the row, its place kept. Whether it was there. */
  remove(id: string): boolean {
    const place = this.db.prepare(`DELETE FROM ${this.table} WHERE id = ? RETURNING rowid`).pluck().get(id);
    if (typeof place === 'number') this.was.set(id, place);
    return place !== undefined;
  }

  /** The rowid to insert it with: its old one, or null (a new one, at the end) where another row has that since. */
  of(id: string): number | null {
    const place = this.was.get(id);
    const taken = this.db.prepare(`SELECT 1 FROM ${this.table} WHERE rowid = ?`).get(place ?? null);
    return place === undefined || taken ? null : place;
  }
}
