/** A row as it slides: where it is drawn now, where it now lies, and its height there. */
export interface SlidingRow31 {
  start: number;
  top: number;
  height: number;
}
/**
 * How each row slides so that they are only ever beside each other (alpha.31): `by` what, and how much of its `foot` waits.
 * When the library's first row goes, the one after it is chosen, and has a line more under it (Add to playlist): drawn
 * where it was, it lay over the row under it all the way. Its new foot opens as that row leaves it room, the two at one pace. Rows that
 * change places do pass each other, and are left as they are.
 */
export function slides31<T extends SlidingRow31>(rows: readonly T[]): (T & { by: number; foot: number })[] {
  const order = [...rows].sort((a, b) => a.top - b.top);
  return order.map((row, i) => {
    const next = order[i + 1];
    const room = next ? next.start - row.start : 0;
    const foot = next && room > 0 ? Math.min(row.height, next.top - row.top) - room : 0;
    return { ...row, by: row.start - row.top, foot: foot >= 1 ? foot : 0 };
  });
}
/**
 * From where it is drawn to where it lies; its sides and head are never cut, so its light and shadow stay. The foot is a
 * share of its height, never px: on a screen of 2 px to the point Chromium 152 paints a moving clip's px at half.
 */
export const slideFrames31 = (by: number, foot: number, height: number, rest = 'none'): Keyframe[] => [
  { translate: `0px ${String(by)}px`, ...(foot > 0 && { clipPath: footCut(foot / height) }) },
  { translate: rest, ...(foot > 0 && { clipPath: footCut(0) }) },
];
const footCut = (share: number): string => `inset(-12px -12px ${String(share * 100)}%)`;
