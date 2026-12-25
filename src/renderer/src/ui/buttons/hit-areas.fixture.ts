/** Independent geometry oracle for the native CSS target checks; never imported by an app entry. */
export interface HitRect30 {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** Half the free gap belongs to each neighbour; painted boxes never move. */
export function hitPadding30(box: HitRect30, neighbours: readonly HitRect30[]) {
  let left = Math.max(0, (32 - (box.right - box.left)) / 2),
    right = left;
  let top = Math.max(0, (32 - (box.bottom - box.top)) / 2),
    bottom = top;
  for (const other of neighbours) {
    if (other === box) continue;
    const ox = Math.max(0, (32 - (other.right - other.left)) / 2),
      oy = Math.max(0, (32 - (other.bottom - other.top)) / 2);
    if (other.top - oy < box.bottom + bottom && other.bottom + oy > box.top - top) {
      if (other.right <= box.left) left = Math.min(left, (box.left - other.right) / 2);
      if (other.left >= box.right) right = Math.min(right, (other.left - box.right) / 2);
    }
    if (other.left - ox < box.right + right && other.right + ox > box.left - left) {
      if (other.bottom <= box.top) top = Math.min(top, (box.top - other.bottom) / 2);
      if (other.top >= box.bottom) bottom = Math.min(bottom, (other.top - box.bottom) / 2);
    }
  }
  return { left, right, top, bottom };
}
