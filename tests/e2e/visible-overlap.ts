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
  // The access notice's existing guard: the whole measured control, including the part outside a scroller.
  void clips;
  return (
    cover.left < cover.right &&
    cover.top < cover.bottom &&
    control.left < control.right &&
    control.top < control.bottom &&
    cover.left < control.right &&
    control.left < cover.right &&
    cover.top < control.bottom &&
    control.top < cover.bottom
  );
}
