import { useEffect, useState } from 'react';

/** Drawn at once: more rows than the tallest window shows. */
export const AT_ONCE = 30;
/** A row with its slide is never lower than this in a list (SlideRow.tsx's min-h-12), however short its words. */
const ROW_PX = 48;
/**
 * Drawn at once in a window `height` px tall: in one column no more rows than the whole window could hold, so a list
 * opens, and Pro and Simple change, with the rows that are seen and few besides. Tiles stand side by side: all AT_ONCE.
 */
export const rowsAtOnce = (
  tiles: boolean,
  height = typeof innerHeight === 'number' ? innerHeight : Infinity,
) => (tiles ? AT_ONCE : Math.min(AT_ONCE, Math.ceil(height / ROW_PX)));
/** Then so many a turn: one takes an older Mac well under the 100 ms a press is answered in. */
export const A_TURN = 20;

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

const ONE = () => 1;

/**
 * How many of a long list's rows to draw now (alpha.31): more than a screenful at once, and the rest a few a turn, so a
 * deck of 300 slides opens as soon as one of ten does, and a press made meanwhile is answered between two turns. Every
 * row comes in the end, as Find, a drag, the keyboard and a screen reader need them. `which` names the list: another
 * one starts again. `must` is a row that has to be there now (it is live, or found): all up to it are drawn at once.
 * `size`: how many rows each of them is, where they hold rows of their own. `atOnce`: how many first (rowsAtOnce).
 */
export function useRowsDrawn(
  which: string,
  count: number,
  must = -1,
  size: (at: number) => number = ONE,
  atOnce = AT_ONCE,
): number {
  const draw = (was: RowsDrawn) => rowsDrawn(was, which, count, must, placesFor(atOnce, 0, count, size));
  const [at, setAt] = useState(() => draw({ which, drawn: 0 }));
  const now = draw(at);
  if (now !== at) setAt(now);
  const next = now.drawn < count ? placesFor(A_TURN, now.drawn, count, size) : 0;
  useEffect(() => {
    if (next === 0) return;
    const turn = setTimeout(() => {
      setAt((was) => (was.which === which ? { which, drawn: next } : was));
    });
    return () => {
      clearTimeout(turn);
    };
  }, [which, next]);
  return Math.min(now.drawn, count);
}
