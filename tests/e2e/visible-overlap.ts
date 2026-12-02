/** The four edges of a measured rectangle, in viewport coordinates. */
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** An ancestor clips only the axes whose overflow is hidden or scrolls. */
export interface ClipBounds extends Bounds {
  clipX: boolean;
  clipY: boolean;
}

/** Whether a cover overlaps the part of a control that its ancestors leave in sight. */
export function overlapsVisibleRect(cover: Bounds, control: Bounds, clips: readonly ClipBounds[]): boolean {
  // A DOM rectangle includes the part outside its scrollers. Only the intersection can cover the notice.
  let { left, top, right, bottom } = control;
  for (const clip of clips) {
    if (clip.clipX) {
      left = Math.max(left, clip.left);
      right = Math.min(right, clip.right);
    }
    if (clip.clipY) {
      top = Math.max(top, clip.top);
      bottom = Math.min(bottom, clip.bottom);
    }
    if (left >= right || top >= bottom) return false;
  }
  return (
    cover.left < cover.right &&
    cover.top < cover.bottom &&
    left < right &&
    top < bottom &&
    cover.left < right &&
    left < cover.right &&
    cover.top < bottom &&
    top < cover.bottom
  );
}
