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
}

/**
 * Where what was up is in `list` now: at its place (of a chorus's places, the one with the most of its neighbours beside
 * it, then the nearest: a verse taken out before it never makes it the next chorus); or, gone from the list, `goneAt`,
 * the place of what comes after it now (the list's length when nothing does): where the most of what was before it is
 * before, and of what was after it, after; one put in just there comes after it. Null when the list has nothing of what it had: another in its place.
 */
export function placeNow(was: Place, list: readonly Row[]): { at: number } | { goneAt: number } | null {
  const row = (i: number) => was.in[i]?.id;
  /** How many of the ones before (-1) or after (1) it are there still, one beside the other, from `list[from]` on. */
  const beside = (from: number, way: 1 | -1): number => {
    let n = 0;
    while (list[from + n * way] && list[from + n * way]?.id === row(was.at + (n + 1) * way)) n += 1;
    return n;
  };
  let at = -1;
  let most = -1;
  list.forEach(({ id }, i) => {
    if (id !== row(was.at)) return;
    const n = beside(i - 1, -1) + beside(i + 1, 1);
    if (n < most || (n === most && Math.abs(i - was.at) >= Math.abs(at - was.at))) return;
    at = i;
    most = n;
  });
  if (at >= 0) return { at };
  // Of a chorus's places, as many come before it as came before it.
  const before = new Map<string, number>();
  for (const { id } of was.in.slice(0, was.at)) before.set(id, (before.get(id) ?? 0) + 1);
  const after = new Set(was.in.slice(was.at + 1).map(({ id }) => id));
  if (!list.some(({ id }) => before.has(id) || after.has(id))) return null;
  let goneAt = 0;
  let right = 0;
  let best = 0;
  list.forEach(({ id }, i) => {
    const left = before.get(id) ?? 0;
    before.set(id, left - 1);
    if (left > 0) right += 1;
    else if (after.has(id)) right -= 1;
    if (right <= best) return;
    goneAt = i + 1;
    best = right;
  });
  return { goneAt };
}

/** `list` with what is gone from it still at the place it left, so the next change is told from there. */
export function withGone<T extends Row>(was: Place<T>, list: readonly T[], goneAt: number): Place<T> {
  return {
    in: [...list.slice(0, goneAt), ...was.in.slice(was.at, was.at + 1), ...list.slice(goneAt)],
    at: goneAt,
  };
}

/** The place Next (1) or Back (-1) goes to from the one up at `at`, or, it gone, from where it was. */
export const placeBeside = (at: number, goneAt: number | undefined, delta: 1 | -1): number =>
  delta > 0 ? (goneAt ?? at + 1) : (goneAt ?? at) - 1;
