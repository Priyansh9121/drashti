/*
 * LIVE's time-bar room (PlayingBars, alpha.25 item 43) keeps one bar's room, 68 px, and scrolls the rest: a second
 * sound or video sits under its fold. Focus scrolling alone brings a focused control in, centred if needed, never its
 * whole row, so Tab to the second row's Play or Pause left its bar and time left cut in a room one row high (Y02,
 * alpha.27; review S1 of s60-rows-ui2). Here Tab to any control of a row brings the whole row in, by the room's own
 * scroll alone: an element's scrollIntoView would scroll every box around it too, LIVE's column among them, and move
 * Go, Cancel and the zoom's buttons, which stay still as bars come and go (video-cue-still.spec.ts).
 */

/** A drawn box: an element's getBoundingClientRect, its top and bottom. */
interface Drawn {
  getBoundingClientRect(): { readonly top: number; readonly bottom: number };
}

/** LIVE's time-bar room, which scrolls its rows. */
export interface BarRoom extends Drawn {
  scrollTop: number;
  readonly clientTop: number;
  readonly clientHeight: number;
}

/** What took focus inside the room. */
export interface FocusedInRoom {
  matches(selector: string): boolean;
  closest(selector: string): Drawn | null;
  readonly ownerDocument: { readonly activeElement: unknown };
  /** Its own box (a control's); without one only its row is judged. */
  getBoundingClientRect?(): { readonly top: number; readonly bottom: number };
}

/** A row of the time bar (PlayingBars' Row). */
const ROW = '[data-testid="time-bar-row"]';

/** Less than this past an edge is a rounding of the drawn boxes, not a row cut (px). */
const EDGE = 0.5;

/**
 * The room's scroll that shows `row` whole, or null when it already does. A row taller than the room (none at h-17)
 * shows its top.
 */
export function wholeRowScroll(room: BarRoom, row: Drawn): number | null {
  const top = room.getBoundingClientRect().top + room.clientTop;
  const bottom = top + room.clientHeight;
  const drawn = row.getBoundingClientRect();
  if (drawn.top < top - EDGE) return room.scrollTop - (top - drawn.top);
  if (drawn.bottom > bottom + EDGE) return room.scrollTop + Math.min(drawn.bottom - bottom, drawn.top - top);
  return null;
}

/**
 * Focus came to `focused` in the room: a frame on, after the browser's own focus scroll, its whole row is brought in,
 * if it is still focused and by the keyboard (its focus ring shows). A click's focus never moves the room under the
 * pointer, where the press would let go on another control.
 */
export function showFocusedRow(
  room: BarRoom,
  focused: FocusedInRoom,
  later: (run: () => void) => unknown = requestAnimationFrame,
): void {
  later(() => {
    if (focused.ownerDocument.activeElement !== focused || !focused.matches(':focus-visible')) return;
    const row = focused.closest(ROW);
    if (!row) return;
    const to = wholeRowScroll(room, row);
    if (to !== null) room.scrollTop = to;
    // A room shorter than its row (the arranged LIVE's split gives it less at a squeeze, operator/live/live-tool-split.ts):
    // the row's top is in sight, and the focused control itself whole too (the lead's condition 2 for B, 16 Dec).
    keepWhole(room, focused);
  });
}

/** The focused control whole in the room, by the room's own scroll alone (its top where it is taller than the room). */
function keepWhole(room: BarRoom, focused: FocusedInRoom): void {
  if (typeof focused.getBoundingClientRect !== 'function') return;
  const own = focused.getBoundingClientRect();
  const to = wholeRowScroll(room, { getBoundingClientRect: () => own });
  if (to !== null) room.scrollTop = to;
}

/**
 * Focus came to `focused` in a room of LIVE's rows with no time-bar rows (the rows after Go and Cancel, which scroll in
 * their share of LIVE at a squeeze, operator/layout/columns/ArrangementLiveTools.tsx): a frame on, after the browser's own focus
 * scroll, the control is brought in whole by the room's own scroll alone, if it is still focused and by the keyboard.
 */
export function showFocusedControl(
  room: BarRoom,
  focused: FocusedInRoom,
  later: (run: () => void) => unknown = requestAnimationFrame,
): void {
  later(() => {
    if (focused.ownerDocument.activeElement !== focused || !focused.matches(':focus-visible')) return;
    keepWhole(room, focused);
  });
}
