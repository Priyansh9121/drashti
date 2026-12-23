/*
 * Where the show is once others have changed what it plays (alpha.31, hard testing: three helpers and one show). The
 * slide on the screens, or its playlist's row, can be taken out, moved, or have others put before it while it is up.
 * Next must still put up what came after it, and Back what came before: by its place number alone, a slide deleted
 * while up made Next pass over the one after it.
 */

interface Row {
  id: string;
}

/** A list as last seen with what is up in it, and its place there. */
export interface Place<T extends Row = Row> {
  in: readonly T[];
  at: number;
  /** It is gone from the list, and only here still. */
  gone?: true;
}

/**
 * Where what was up is in `list` now, told by the most of the two lists that is in the same order, so of a chorus's
 * places it is its own, whatever went or came round it: at its place (moved: the nearest of its places); or, gone from
 * the list, `goneAt`, the place of what comes after it now (the list's length when nothing does), one put in just there
 * with it. Null when the list has nothing of what it had: another in its place. `anew`: another order was chosen, so any
 * place of it there is its own.
 */
export function placeNow(
  was: Place,
  list: readonly Row[],
  anew = false,
): { at: number } | { goneAt: number } | null {
  const id = was.in[was.at]?.id;
  if (id === undefined) return null;
  const places = (rows: readonly Row[]) => rows.flatMap((r, i) => (r.id === id ? [i] : []));
  const [only, ...more] = places(list);
  const fewer = (only === undefined ? 0 : 1 + more.length) < places(was.in).length;
  // The one of its id, before and now: there, whatever else moved. Only a chorus, or one gone, is looked for further.
  if (only !== undefined && more.length === 0 && !fewer) return { at: only };
  // One gone before is gone still while the list has no more of it: never the chorus after it.
  const old = was.in.map((r, i) => (was.gone && fewer && i === was.at ? undefined : r.id));
  // The same from the start on, and from the end back: most changes leave only a row or two between.
  const shorter = Math.min(old.length, list.length);
  let head = 0;
  while (head < shorter && old[head] === list[head]?.id) head += 1;
  if (was.at < head) return { at: was.at };
  let tail = 0;
  while (tail < shorter - head && old.at(-1 - tail) === list.at(-1 - tail)?.id) tail += 1;
  if (was.at >= old.length - tail) return { at: was.at + list.length - old.length };
  const a = old.slice(head, old.length - tail);
  const b = list.slice(head, list.length - tail).map((r) => r.id);
  // All of it new (a presentation imported again): nothing to look for, however long.
  const had = new Set(a);
  if (head + tail === 0 && list.length > 0 && !b.some((r) => had.has(r))) return null;
  const near = (row: string | undefined): number | undefined =>
    list
      .flatMap((r, i) => (r.id === row ? [i] : []))
      .sort((x, y) => Math.abs(x - was.at) - Math.abs(y - was.at))[0];
  const at = near(id);
  const its = at !== undefined && (anew || !fewer) ? { at } : null;
  // Two long lists much unlike (hundreds of pictures shuffled) would hold the show up: the nearest of its places, or
  // after the last one before it that is there still.
  if (a.length * b.length > 40_000) {
    const still = new Set<string | undefined>(b);
    const before = near(old.slice(head, was.at).findLast((r) => still.has(r)));
    return its ?? { goneAt: before === undefined ? head : before + 1 };
  }
  /** How many of both follow in the same order from `a[i]` and `b[j]` on. */
  const width = b.length + 1;
  const kept = new Uint32Array((a.length + 1) * width);
  const keptFrom = (i: number, j: number): number => kept[i * width + j] ?? 0;
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1)
      kept[i * width + j] =
        a[i] === b[j] ? keptFrom(i + 1, j + 1) + 1 : Math.max(keptFrom(i + 1, j), keptFrom(i, j + 1));
  let goneAt = head;
  for (let i = 0, j = 0; i <= was.at - head && j < b.length;)
    if (a[i] === b[j]) {
      if (i === was.at - head) return { at: head + j };
      i += 1;
      j += 1;
      goneAt = head + j;
    } else if (keptFrom(i + 1, j) >= keptFrom(i, j + 1)) i += 1;
    else j += 1;
  return its ?? { goneAt };
}

/**
 * `list` with what is gone from it still at the place it left, so the next change is told from there; and with those
 * beside it that are gone too (every slide hidden, for a moment), so any put back is before or after it as it was.
 */
export function withGone<T extends Row>(was: Place<T>, list: readonly T[], goneAt: number): Place<T> {
  const here = new Set(list.map((r) => r.id));
  const gone = (i: number): boolean => was.in[i] !== undefined && !here.has(was.in[i].id);
  let from = was.at;
  while (gone(from - 1)) from -= 1;
  let to = was.at + 1;
  while (gone(to)) to += 1;
  return {
    in: [...list.slice(0, goneAt), ...was.in.slice(from, to), ...list.slice(goneAt)],
    at: goneAt + was.at - from,
    gone: true,
  };
}

/** The place Next (1) or Back (-1) goes to from the one up at `at`, or, it gone, from where it was. */
export const placeBeside = (at: number, goneAt: number | undefined, delta: 1 | -1): number =>
  delta > 0 ? (goneAt ?? at + 1) : (goneAt ?? at) - 1;
