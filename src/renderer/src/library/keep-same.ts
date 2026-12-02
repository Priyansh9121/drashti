/*
 * What a library read brings again, kept as the window already has it (responsiveness, owner's item 7): the main
 * process sends a fresh copy of a presentation, or of the library's list, every time the library changes (every 2 s
 * during an import, Session 23), even when this one is just as it was. A fresh object draws every slide row's picture
 * again (each SlideView is drawn again for a new slide object, however alike), so a read keeps the parts that are the
 * same as before: the very objects the window had, down to each slide. Only what really changed is new, so only its
 * rows draw again; and a read that changed nothing keeps the whole, and draws nothing.
 *
 * For plain data as it comes over IPC (objects, arrays, strings, numbers, booleans, null): anything else is taken
 * as it comes.
 */

type Plain = Record<string, unknown>;

function isPlain(value: unknown): value is Plain {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

/** `next`, with every part equal to `prev`'s part in the same place replaced by `prev`'s own; `prev` when all are. */
export function keepSame<T>(prev: T, next: T): T {
  if (Object.is(prev, next)) return prev;
  if (Array.isArray(prev) && Array.isArray(next)) {
    let same = prev.length === next.length;
    const out = next.map((value: unknown, i) => {
      const kept = i < prev.length ? keepSame<unknown>(prev[i], value) : value;
      if (kept !== prev[i]) same = false;
      return kept;
    });
    return (same ? prev : out) as T;
  }
  if (isPlain(prev) && isPlain(next)) {
    const before = Object.keys(prev);
    const keys = Object.keys(next);
    let same = before.length === keys.length;
    const out: Plain = {};
    for (const key of keys) {
      const had = Object.hasOwn(prev, key);
      const kept = had ? keepSame<unknown>(prev[key], next[key]) : next[key];
      if (!had || kept !== prev[key]) same = false;
      out[key] = kept;
    }
    return (same ? prev : out) as T;
  }
  return next;
}

/**
 * The library's list read again: each row as the window has it where it is the same (matched by its id, as an import
 * puts new rows in among the old), in the new order. Always a new list: the playlists read their items again when the
 * list changes (playlist-store.ts), and a library change of media alone (a file found, lost or converted) must still
 * reach a playlist's media rows, as before. A row that is the same keeps its object, so nothing drawn from it (the
 * open presentation's menu, its row in the list) draws again.
 */
export function keepRows<T extends { id: string }>(prev: readonly T[], next: readonly T[]): T[] {
  const had = new Map(prev.map((row) => [row.id, row]));
  return next.map((row) => {
    const was = had.get(row.id);
    return was === undefined ? row : keepSame(was, row);
  });
}
