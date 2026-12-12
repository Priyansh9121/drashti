/**
 * One drop language (alpha.28 UI P2, left audit B4; ART-DIRECTION.md §4: "the five become one"): a whole area that
 * takes a drop is warmed by colour (P0's --d-hover; the look's panel-2 until P0's tokens are there) inside a 2 px
 * field edge drawn as an inset shadow (the art director's ruling, 16:0x), at the Layout's row radius, at once; where it
 * has room, words say what the drop does. A contrast theme (forced colours) draws no shadow, so there the edge is an
 * outline in the system's colours. A single row keeps ListRow's list-row-drop (ui/row-drop.css: the line from the centre).
 */
export const DROP_AREA =
  'rounded-md bg-[var(--d-hover,var(--color-panel-2))] shadow-[inset_0_0_0_2px_var(--color-field)] forced-colors:outline-2 forced-colors:-outline-offset-2';

/** The words over an area while a drop is over it: opaque, on the area's warm fill (DROP_AREA's). */
export const DROP_COVER =
  'pointer-events-none flex flex-col items-center justify-center gap-2 p-4 text-center text-sm font-medium text-fg';
