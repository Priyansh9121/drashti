/**
 * How far to each side a showpiece from this part of the window may reach: nothing may ever lie over LIVE, also while
 * only the wallpaper is there, so what flies that way goes behind its edge. A question that is open lies over LIVE itself,
 * and what flies in it is whole.
 */
export function besideLive31(from: Pick<DOMRect, 'left' | 'right'>): { left: number; right: number } {
  const live = document.querySelector('[aria-modal="true"]')
    ? null
    : document.querySelector('[data-testid="live-preview"]')?.getBoundingClientRect();
  return {
    left: live && live.right <= from.left ? live.right : 0,
    right: live && live.left >= from.right ? live.left : innerWidth,
  };
}
