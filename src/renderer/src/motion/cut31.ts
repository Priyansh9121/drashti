/*
 * A cut that moves is written in shares of the box it cuts, never in px (alpha.31, 23 Dec). On a screen of 2 px to the
 * point (a Mac's own) Chromium 152 paints the lengths of an animated clip-path at half, the round of its corners too, and
 * what was cut so jumped to its place as the movement ended. Seen on a page with nothing else on it: px and cqw, inset,
 * circle and polygon, alone or beside a transform, in `animate()` and in @keyframes. Shares it paints right. It paints px
 * right too in a cut that stands still, is paused, goes by a CSS transition, or has the opacity in the same frames.
 */
interface Size31 {
  readonly width: number;
  readonly height: number;
}
/** Top, right, bottom, left, in px. */
export type Sides31 = readonly [number, number, number, number];
/** `px` of a `whole`, as a share. */
export const share31 = (px: number, whole: number): string =>
  `${String(whole > 0 ? Number(((100 * px) / whole).toFixed(4)) : 0)}%`;

/**
 * An `inset()` of `box`: how far each side is cut, in px, from the top the way a clock goes (less than 0: outside it), and
 * its corners in px as a border-radius says them.
 */
export function inset31(box: Size31, sides: Sides31, round?: string): string {
  const cut = sides.map((px, i) => share31(px, i % 2 === 0 ? box.height : box.width)).join(' ');
  if (round === undefined) return `inset(${cut})`;
  const [across = '', down = across] = round.split('/');
  const corners = (words: string, whole: number) =>
    words.trim().replace(/([\d.]+(?:e[+-]?\d+)?)px/gu, (_, px: string) => share31(Number(px), whole));
  return `inset(${cut} round ${corners(across, box.width)} / ${corners(down, box.height)})`;
}
