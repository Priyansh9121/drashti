type Room = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

/**
 * How far a showpiece from this part of the window may reach: nothing may ever lie over LIVE, also while only the
 * wallpaper is there, so what flies that way goes behind its edge. A question that is open lies over LIVE itself, and
 * what flies in it is whole.
 */
export function besideLive31(from: Room): Room {
  const room = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const live = document.querySelector('[aria-modal="true"]')
    ? null
    : document.querySelector('[data-testid="live-preview"]')?.getBoundingClientRect();
  if (!live) return room;
  if (live.left >= from.right) return { ...room, right: live.left };
  if (live.right <= from.left) return { ...room, left: live.right };
  if (live.bottom <= from.top) return { ...room, top: live.bottom };
  return live.top >= from.bottom ? { ...room, bottom: live.top } : room;
}
