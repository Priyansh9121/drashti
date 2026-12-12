/*
 * A touch answers at once on the phone pages (alpha.28 UI pass, P7; audit 6 P1 and B-P1): until then a tap gave no
 * feedback until the network answered. A pressed fill, colour only (no move, no scale, no lift), from the shared tokens
 * as Saral draws them (P0's --d-press and --d-hover, said on body: web/layout-phone.css); a pointed-at field only where
 * a pointer can hover (Tailwind's hover is gated by `(hover: hover)`, so a touch never leaves one behind). Reduced
 * motion stops every fade (app.css). Buttons are ui/Button's: P0's press draws on them, never on a show control.
 */

/**
 * A tile or row that puts a slide up (a show control), or folds a row: its pressed fill comes and goes in the same
 * frame as the finger, never faded (docs/design.md: show controls change at once).
 */
export const PRESS_SHOW = 'enabled:hover:bg-(--d-hover) enabled:active:bg-(--d-press)';
/** Its edge comes forward under the finger too, where no live frame or found slide's outline is (they stay). */
export const PRESS_EDGE = 'enabled:active:border-line-strong';
/** A tab: the same fill at once on the press, easing back over --dur-press as the finger lifts. */
export const PRESS_TAB =
  'transition-[background-color] duration-(--dur-press) ease-out active:bg-(--d-press) active:duration-(--dur-instant)';
/** A tab not shown now: the pointed-at field (the shown tab keeps its own fill). */
export const HOVER_TAB = 'hover:bg-(--d-hover)';
