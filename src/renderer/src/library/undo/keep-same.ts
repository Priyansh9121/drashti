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
  // The copy starts at the first part that differs (N29, alpha.27): a read that changed nothing, the usual one, walks
  // both and builds nothing. Building a copy of every level and dropping it cost a quarter more (a 2,000-slide kirtan
  // read again: 5.1 ms, now 3.9; reports/n-a27-keepsame.md).
  if (Array.isArray(prev) && Array.isArray(next)) return keepArray(prev, next) as T;
  if (isPlain(prev) && isPlain(next)) return keepObject(prev, next) as T;
  return next;
}

/**
 * A key of `o`'s own (U25): plain assignment of "__proto__" sets the object's prototype instead, so that key alone is
 * defined. Every other key is assigned as before (the usual read builds nothing, and a copy stays as quick).
 */
function put(o: Plain, key: string, value: unknown): void {
  if (key === '__proto__')
    Object.defineProperty(o, key, { value, enumerable: true, writable: true, configurable: true });
  else o[key] = value;
}

function keepArray(prev: readonly unknown[], next: readonly unknown[]): readonly unknown[] {
  // Another length is never the same: its copy starts at once.
  let out: unknown[] | undefined = prev.length === next.length ? undefined : [];
  for (let i = 0; i < next.length; i++) {
    const kept = i < prev.length ? keepSame(prev[i], next[i]) : next[i];
    if (out) out.push(kept);
    else if (kept !== prev[i]) {
      // Every place before this one was prev's own.
      out = prev.slice(0, i);
      out.push(kept);
    }
  }
  return out ?? prev;
}

function keepObject(prev: Plain, next: Plain): Plain {
  const keys = Object.keys(next);
  let out: Plain | undefined;
  let j = 0;
  for (const key of keys) {
    const had = Object.hasOwn(prev, key);
    const kept = had ? keepSame(prev[key], next[key]) : next[key];
    if (out) put(out, key, kept);
    else if (!had || kept !== prev[key]) {
      // Every key before this one was prev's own and the same: in next's order.
      out = {};
      for (const before of keys.slice(0, j)) put(out, before, prev[before]);
      put(out, key, kept);
    }
    j++;
  }
  if (out) return out;
  // Each of next's keys is prev's, the same: prev, unless prev has keys next has not.
  if (Object.keys(prev).length === keys.length) return prev;
  const fewer: Plain = {};
  for (const key of keys) put(fewer, key, prev[key]);
  return fewer;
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

/** As keepRows, but the very list the window had when every row is the same and in its place. */
export function keepList<T extends { id: string }>(prev: T[], next: readonly T[]): T[] {
  const kept = keepRows(prev, next);
  return kept.length === prev.length && kept.every((row, i) => row === prev[i]) ? prev : kept;
}
