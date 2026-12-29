import type { Db } from '../base/database';

/**
 * `read`, its last answer kept until anything in the library is written, by this connection or another. As a deck goes
 * live every Remote reads its slides in the same moment, and thirty reads of a long one, one after the other, stood in
 * front of the operator's Next (alpha.33). In a transaction it is read each time: what was written in one taken back
 * is not counted back.
 */
export function lastRead<T>(db: Db, read: (id: string) => T): (id: string) => T {
  const written = db
    .prepare("SELECT total_changes() || ':' || data_version FROM pragma_data_version")
    .pluck();
  let last: { id: string; at: unknown; answer: T } | null = null;
  return (id) => {
    if (db.inTransaction) return read(id);
    const at = written.get();
    if (last?.id !== id || last.at !== at) last = { id, at, answer: read(id) };
    return last.answer;
  };
}
