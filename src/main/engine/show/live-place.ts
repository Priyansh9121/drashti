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
  const placesIn = (rows: readonly Row[]) => rows.flatMap((r, i) => (r.id === id ? [i] : []));
  const all = placesIn(list);
  const fewer = all.length < placesIn(was.in).length;
  // The one of its id, before and now: there, whatever else moved. Only a chorus, or one gone, is looked for further.
  if (all[0] !== undefined && all.length === 1 && !fewer) return { at: all[0] };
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
  // Each row that is in both, at `i` and `j`, by how many follow it in the same order (from the last row back; `furthest`:
  // the last place in `b` with so many to follow). Only these are looked at, so hundreds of rows sorted anew, or one
  // dragged from end to end, never hold the show up.
  const places = new Map<string | undefined, number[]>();
  for (const [j, r] of b.entries()) places.set(r, [...(places.get(r) ?? []), j]);
  const pairs: { i: number; j: number }[][] = [];
  const furthest: number[] = [];
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (const j of places.get(a[i]) ?? []) {
      let follow = 0;
      for (let end = furthest.length; follow < end;) {
        const half = (follow + end) >> 1;
        if ((furthest[half] ?? 0) > j) follow = half + 1;
        else end = half;
      }
      furthest[follow] = j;
      (pairs[follow] ??= []).push({ i, j });
    }
  // All of it new (a presentation imported again).
  if (head + tail === 0 && list.length > 0 && pairs.length === 0) return null;
  let goneAt = head;
  let [i, j] = [0, 0];
  for (const same of pairs.reverse()) {
    const left = same.filter((pair) => pair.i >= i && pair.j >= j);
    const next = left.findLast((pair) => pair.j === j) ?? left[0];
    if (!next || next.i > was.at - head) break;
    if (next.i === was.at - head) return { at: head + next.j };
    [i, j] = [next.i + 1, next.j + 1];
    goneAt = head + j;
  }
  // Moved, or another order chosen: the nearest of its places.
  const [near] = anew || !fewer ? all.sort((x, y) => Math.abs(x - was.at) - Math.abs(y - was.at)) : [];
  return near === undefined ? { goneAt } : { at: near };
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
