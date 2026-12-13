/*
 * Signature 3's drawn details (alpha.28, P12; the owner, 10 Dec: red = now, a NEXT colour for next, viewfinder corners
 * on LIVE, the wordmark, light and dark alike, Reduce motion respected; his "mahant swami colours"). Their class names
 * live here so the unit tests can pin them (signature.test.ts) and every place draws them the same way. Nothing here
 * moves: no transition and no animation, so Reduce motion has nothing to stop, and a show control's colour changes in
 * the same frame as the screens. Each is decoration beside words or a state that is said otherwise (aria-hidden, gone
 * in forced colours), except the open tool's bar, which forced colours draw in Highlight as before.
 */
import { cx } from './cx';

/** LIVE's four viewfinder corners, clockwise from the top left. */
export const LIVE_CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const;
export type LiveCorner = (typeof LIVE_CORNERS)[number];

/**
 * Each corner's place: an L, 14 px each way and 2 px thick, 2 px outside the frame's edge (-4 px from the frame's box,
 * which its own 2 px border fills), so it never lies over the picture. The frame's padding and Up next's 6 px gap
 * under it leave the room: nothing round LIVE moves (a28-sig4.spec.ts measures it).
 */
const CORNER_PLACE: Readonly<Record<LiveCorner, string>> = {
  'top-left': '-top-1 -left-1 border-t-2 border-l-2 rounded-tl-sm',
  'top-right': '-top-1 -right-1 border-t-2 border-r-2 rounded-tr-sm',
  'bottom-right': '-right-1 -bottom-1 border-r-2 border-b-2 rounded-br-sm',
  'bottom-left': '-bottom-1 -left-1 border-b-2 border-l-2 rounded-bl-sm',
};

/**
 * The corners' box: the frame's own (its wrapper's), reaching out with it in Depth, where the frame takes the inset's
 * room back (look-depth.css; operator/live-corners.css does the same for the corners).
 */
export const LIVE_CORNERS_BOX = 'pointer-events-none absolute inset-0';

/** A viewfinder corner: LIVE's frame's red while something is on the screens, its quiet edge while nothing is. */
export function liveCornerClass(corner: LiveCorner, lit: boolean): string {
  return cx(
    'pointer-events-none absolute size-3.5 forced-colors:hidden',
    CORNER_PLACE[corner],
    lit ? 'border-live-edge' : 'border-line-strong',
  );
}

/**
 * Next's flame (flame.ts): a 3 px bhagwa line along its foot, inside its edge where a bhagwa reads on the primary's
 * fill (--next-flame), else just under it on the panel in the look's own `next` (--next-flame-under), in the 6 px
 * before Up next. The other is transparent; neither takes room, so Next keeps its size and LIVE its height.
 */
export const NEXT_FLAME_INSIDE =
  'pointer-events-none absolute inset-x-1.5 bottom-0.5 h-[3px] rounded-full bg-(--next-flame) forced-colors:hidden';
export const NEXT_FLAME_UNDER =
  'pointer-events-none absolute inset-x-0 -bottom-[5px] h-[3px] rounded-full bg-(--next-flame-under) forced-colors:hidden';

/** Up next's bhagwa dot, before its words (6 px, the NEXT row's colour: `next`, 3:1 on every surface). */
export const UP_NEXT_DOT =
  'mr-1.5 inline-block size-1.5 rounded-full bg-next align-middle forced-colors:hidden';

/** The brand's gold tick (brand.ts) on a chosen row: 3 px along its start, inside it (a shadow takes no room). */
export const GOLD_TICK = 'shadow-[inset_3px_0_0_var(--brand-gold)]';

/** The open tool's bar in the brand's gold (alpha.28 P4b's tie, the accent until Signature 3). */
export const GOLD_BAR = 'bg-(--brand-gold) forced-colors:bg-[Highlight]';

/** The chosen wallpaper: its edge in gold, its ✓ on gold in the sign's colour that reads there. */
export const GOLD_EDGE = 'border-(--brand-gold)';
export const GOLD_SIGN = 'bg-(--brand-gold) text-(--brand-gold-on)';

/**
 * A gold hairline (brand.ts, see-through): a group's line in the running order (and the status bar's top edge until
 * alpha.28.1, when the bar went: the strip under it keeps its Layout's own line, operator/layout-topbar.css).
 */
export const GOLD_LINE_BG = 'bg-(--brand-gold-line)';
export const GOLD_LINE_BORDER = 'border-(--brand-gold-line)';
