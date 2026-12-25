/** The playlist views, kept in this plain module (no JSX) so code outside the renderer's JSX build, such as the
 * arrangement geometry the e2e specs import, can name them; PlaylistLayout.tsx re-exports both. */
export const PLAYLIST_LAYOUTS = ['list', 'grid', 'cards'] as const;
export type PlaylistLayout = (typeof PLAYLIST_LAYOUTS)[number];

interface TileBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** DOM order is show order. Compare X within the first visual row at or below Y. */
export function gridInsertionIndex(boxes: readonly TileBounds[], x: number, y: number): number {
  const first = boxes.findIndex((box) => y < box.top + box.height);
  if (first < 0) return boxes.length;
  const start = boxes[first];
  if (!start || y < start.top) return first;
  let at = first;
  for (; at < boxes.length; at++) {
    const box = boxes[at];
    if (!box || Math.abs(box.top - start.top) > 1) break;
    if (x < box.left + box.width / 2) return at;
  }
  return at;
}
