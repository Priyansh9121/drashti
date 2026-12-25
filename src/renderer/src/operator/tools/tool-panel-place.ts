import type { Box31 } from '../../ui/lists/follow-light';

const PANEL_WIDTH = 280;
/** Free of what stands round it. */
const GAP = 6;

/**
 * Where the tools' open panel stands. The column itself grows wide, over the open tool's own place: under Next, a waiting
 * cue and their warnings, and over the sound's levels, where every row has room (`needs`: with room between the rows, or
 * close). Else at the end of the middle, over the slides. So it is never over LIVE, Up next, Back, Next, Oops, Go or the
 * levels.
 */
export function panelPlace(
  column: Box31,
  under: { readonly top: number; readonly bottom: number },
  middle: Box31,
  needs: { readonly roomy: number; readonly close: number },
): Box31 & { readonly room: 'roomy' | 'close'; readonly joined: boolean } {
  const free = under.bottom - under.top - 2 * GAP;
  const room = needs.roomy > free && needs.close <= free ? 'close' : 'roomy';
  if (needs[room] <= free)
    return {
      left: column.left + column.width - PANEL_WIDTH,
      top: under.top + GAP,
      width: PANEL_WIDTH,
      height: needs[room],
      room,
      joined: true,
    };
  return {
    left: middle.left + middle.width - PANEL_WIDTH - GAP,
    top: middle.top + GAP,
    width: PANEL_WIDTH,
    height: Math.min(needs.roomy, middle.height - 2 * GAP),
    room,
    joined: false,
  };
}
