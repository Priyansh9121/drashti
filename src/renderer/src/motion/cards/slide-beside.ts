import { inset31 } from '../showpieces/cut';

/** A row as it slides: where it is drawn now, where it now lies, and its height there. */
export interface SlidingRow31 {
  start: number;
  top: number;
  height: number;
  /** The bare strip it keeps at its own foot, before the next row. */
  gap?: number;
}
/**
 * How each row slides so that they are only ever beside each other (alpha.31): `by` what, and how much of its `foot` waits.
 * When the library's first row goes, the one after it is chosen, and has a line more under it (Add to playlist): drawn
 * where it was, it lay over the row under it all the way. Its new foot opens as that row leaves it room, the two at one
 * pace, and the strip between them stays bare. A row that stays where it is may have a foot that waits too: the first, when
 * one further down goes. Rows that change places do pass each other, and are left as they are.
 */
export function slides31<T extends SlidingRow31>(rows: readonly T[]): (T & { by: number; foot: number })[] {
  const order = [...rows].sort((a, b) => a.top - b.top);
  return order.map((row, i) => {
    const next = order[i + 1];
    const room = next ? next.start - row.start : 0;
    const foot = next && room > 0 ? Math.min(row.height, next.top - row.top) - room : 0;
    return { ...row, by: row.start - row.top, foot: foot >= 1 ? foot + (row.gap ?? 0) : 0 };
  });
}
/** The bare strip at a row's foot, as its style has it. */
export const gapOf31 = (row: Element): number => Number.parseFloat(getComputedStyle(row).paddingBottom) || 0;
/** From where it is drawn to where it lies; its sides and head are never cut, so its light and shadow stay. */
export function slideFrames31(
  { by, foot, box }: { by: number; foot: number; box: { width: number; height: number } },
  rest = 'none',
): Keyframe[] {
  const cut = (at: number) => foot > 0 && { clipPath: inset31(box, [-12, -12, at, -12]) };
  return [
    { translate: `0px ${String(by)}px`, ...cut(foot) },
    { translate: rest, ...cut(0) },
  ];
}
