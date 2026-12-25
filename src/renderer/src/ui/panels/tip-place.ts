/** Where a hover tip stands, and that it never lies over LIVE's picture. */

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface TipPlace {
  readonly x: number;
  readonly y: number;
  readonly below: boolean;
}

/** From its key, from the window's edge, and from LIVE's picture (px). */
const FROM_KEY = 6;
const FROM_EDGE = 4;
const FROM_LIVE = 4;

/**
 * Over its key, or under it where that is asked for or there is no room. Where it would lie over `live` (alpha.31: tips
 * of the top bar's keys and of a playlist's rows did), it goes to the side its key is on; a key over or under LIVE keeps
 * its tip on that side, close to it. `live` is null where there is none, and for a key in LIVE itself.
 */
export function tipPlace(
  key: Box,
  tip: { readonly width: number; readonly height: number },
  windowWidth: number,
  side: 'top' | 'bottom',
  live: Box | null,
): TipPlace {
  const middle = (key.left + key.right) / 2;
  const most = windowWidth - tip.width - FROM_EDGE;
  const x = Math.max(FROM_EDGE, Math.min(middle - tip.width / 2, most));
  const over = key.top - tip.height - FROM_KEY;
  const under = key.bottom + FROM_KEY;
  const below = side === 'bottom' || over <= FROM_EDGE + 2;
  const at = { x, y: below ? under : over, below };
  const covers = (p: TipPlace) =>
    live !== null &&
    p.x < live.right &&
    p.x + tip.width > live.left &&
    p.y < live.bottom &&
    p.y + tip.height > live.top;
  if (live === null || !covers(at)) return at;
  const beside = [
    ...(middle < live.left ? [{ ...at, x: live.left - FROM_LIVE - tip.width }] : []),
    ...(middle > live.right ? [{ ...at, x: live.right + FROM_LIVE }] : []),
    ...(key.bottom <= live.top ? [{ ...at, y: live.top - FROM_LIVE - tip.height }] : []),
    ...(key.top >= live.bottom ? [{ ...at, y: under, below: true }] : []),
  ];
  return beside.find((p) => p.x >= FROM_EDGE && p.x <= most && p.y >= FROM_EDGE && !covers(p)) ?? at;
}
