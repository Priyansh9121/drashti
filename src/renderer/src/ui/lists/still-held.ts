/** A move with no button is believed at once when the last held one is this long ago: the hand has been away. */
const STRAY_MS = 100;

let lastHeld = Number.NEGATIVE_INFINITY;
let stray: number | null = null;

/**
 * Whether a drag's move is still by the hand that holds it. A letting go nobody heard (a system box took the mouse) shows
 * as moves with no button: `letGo` is called, so nothing sticks to the mouse. One such move alone, in the middle of a
 * drag, is a stray (alpha.31): it moves nothing, and the drag goes on with the next held one.
 */
export function stillHeld<E extends { buttons: number; timeStamp: number }>(
  e: E,
  letGo: (e: E) => void,
): boolean {
  if ((e.buttons & 1) === 1) {
    lastHeld = e.timeStamp;
    stray = null;
    return true;
  }
  if (stray === null && e.timeStamp - lastHeld < STRAY_MS) stray = e.timeStamp;
  else if (stray !== e.timeStamp) letGo(e);
  return false;
}

// A press holds too, before its first move.
if (typeof window !== 'undefined')
  window.addEventListener('pointerdown', (e) => stillHeld(e, () => undefined), true);
