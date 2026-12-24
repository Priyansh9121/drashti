import { useEffect, useRef, useState } from 'react';

/** Drawn at once: more rows than the tallest window shows. */
export const AT_ONCE = 30;
/** Then so many a turn at first: one takes an older Mac well under the 100 ms a press is answered in. */
export const A_TURN = 20;
/** And then as many as a turn draws in this time: each turn costs the window the same again, however few it draws. */
const TURN_MS = 40;
/** Never more, however fast the one before was: a deck of pictures may follow a song's words. */
const MOST_A_TURN = 160;

/** How many the next turn draws, the last one having taken `ms` from its start to this one's for its `size`. */
export function nextTurn(size: number, ms: number): number {
  const fit = Math.floor((size * TURN_MS) / Math.max(1, ms));
  return Math.max(A_TURN, Math.min(fit, 2 * size, MOST_A_TURN));
}

/** What a list has drawn: `drawn` of its rows, or every one it has and will have. */
export interface RowsDrawn {
  readonly which: string;
  readonly drawn: number;
}

/**
 * What to draw of the list `which` with `count` rows, after `was`. Once all are drawn they stay so: a row put in later
 * comes in the same draw as the change that made it, as its motion and the keyboard on it need. An empty list may
 * still be waiting for its rows, so it is not all drawn yet.
 */
export function rowsDrawn(
  was: RowsDrawn,
  which: string,
  count: number,
  must: number,
  atOnce = AT_ONCE,
): RowsDrawn {
  const drawn = Math.max(was.which === which ? was.drawn : 0, atOnce, must + 1);
  const now = count > 0 && drawn >= count ? Infinity : drawn;
  return was.which === which && was.drawn === now ? was : { which, drawn: now };
}

/** The place after `from` by which so many `rows` are filled, each place holding `size` of them. */
export function placesFor(rows: number, from: number, count: number, size: (at: number) => number): number {
  let at = from;
  for (let left = rows; left > 0 && at < count; at += 1) left -= size(at);
  return at;
}

/** A list as it was last drawn, and those of its rows that came many at once and wait for a turn of their own. */
export interface RowsComing {
  readonly which: string;
  readonly ids: readonly string[];
  readonly coming: ReadonlySet<string>;
}
export const NONE_COMING: ReadonlySet<string> = new Set();

/** Which rows of the list `which`, now `ids`, wait, after `was`: of those new in a list shown already, all but the first. */
export function rowsComing(was: RowsComing, which: string, ids: readonly string[]): RowsComing {
  if (was.which === which && was.ids === ids) return was;
  if (was.which !== which || was.ids.length === 0) return { which, ids, coming: NONE_COMING };
  const had = new Set(was.ids);
  const later = ids.filter((id) => !had.has(id)).slice(AT_ONCE);
  return { which, ids, coming: later.length > 0 ? new Set([...was.coming, ...later]) : was.coming };
}

const ONE = () => 1;

/**
 * How many of a long list's rows to draw now (alpha.31): more than a screenful at once, and the rest a few a turn, so a
 * deck of 300 slides opens as soon as one of ten does, and a press made meanwhile is answered between two turns. Every
 * row comes in the end, as Find, a drag, the keyboard and a screen reader need them. `which` names the list: another
 * one starts again. `must` is a row that has to be there now (it is live, or found): all up to it are drawn at once.
 * `size`: how many rows each of them is, where they hold rows of their own.
 */
export function useRowsDrawn(
  which: string,
  count: number,
  must = -1,
  size: (at: number) => number = ONE,
): number {
  const draw = (was: RowsDrawn) => rowsDrawn(was, which, count, must, placesFor(AT_ONCE, 0, count, size));
  const [at, setAt] = useState(() => draw({ which, drawn: 0 }));
  const now = draw(at);
  if (now !== at) setAt(now);
  const [turn, setTurn] = useState(A_TURN);
  const began = useRef(0);
  const next = now.drawn < count ? placesFor(turn, now.drawn, count, size) : 0;
  // Small again for another list, or for what comes to this one once it is all drawn: it may be heavier.
  if (turn !== A_TURN && (next === 0 || now.which !== at.which)) setTurn(A_TURN);
  useEffect(() => {
    if (next === 0) {
      began.current = 0;
      return;
    }
    const later = setTimeout(() => {
      const from = began.current;
      began.current = performance.now();
      if (from > 0) setTurn(nextTurn(turn, began.current - from));
      setAt((was) => (was.which === which ? { which, drawn: next } : was));
    });
    return () => {
      clearTimeout(later);
    };
  }, [which, next, turn]);
  return Math.min(now.drawn, count);
}

/**
 * The rows of a list, shown already, not to draw yet: a hundred put back by one Undo, drawn in one change, held the window
 * for 0.2 s, a press with it (alpha.31). The first of them come with the change, as one put in alone does, for its motion
 * and the keyboard on it; the rest so many a turn. How a list opens is useRowsDrawn's.
 */
export function useRowsComing(which: string, ids: readonly string[]): ReadonlySet<string> {
  const [at, setAt] = useState<RowsComing>(() => ({ which, ids, coming: NONE_COMING }));
  const now = rowsComing(at, which, ids);
  if (now !== at) setAt(now);
  const { coming } = now;
  useEffect(() => {
    if (coming.size === 0) return;
    const later = setTimeout(() => {
      setAt((was) => ({ ...was, coming: new Set([...was.coming].slice(AT_ONCE)) }));
    });
    return () => {
      clearTimeout(later);
    };
  }, [coming]);
  return coming;
}
