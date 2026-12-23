import { create } from 'zustand';

/**
 * Where the notices stand (alpha.21, the fit pass: a notice floating over the live column covered its controls, the
 * levels' Sound on and Audio's buttons): the live column's foot, which LiveColumn gives while it is up, so a notice
 * takes its room from what scrolls under the LIVE block and lies over nothing; null without one (the practice show),
 * where they float in the window's bottom-right corner as before.
 */
export const useNoticePlace = create<{ place: HTMLElement | null }>(() => ({ place: null }));

/**
 * What of the notices' place is wanted whole (px), with the place's own room around it: the newest notice (or an
 * import's line) and the status cards after it, at the place's end, the end kept in sight (operator/StatusBar.tsx,
 * NoticeArea). Since alpha.28.1, when the cards came there from the status bar: counted, so a long notice (a backup's
 * folder) never scrolls a warning's OK out of sight where the room allows both (scheduled-backups :210).
 */
export function wantedWhole(place: HTMLElement): number {
  const area = place.firstElementChild;
  // Of notices in a stack (motion/notice-stack31.css) the front one, with the edges over it and "2 more": as much open as
  // folded, so that nothing turns on whether they are open.
  const front = place.querySelector<HTMLElement>("[data-stack31] [data-stand31='front']");
  const over = front ? Number.parseFloat(getComputedStyle(front).getPropertyValue('--over31')) : 0;
  const last =
    front ??
    ([...place.querySelectorAll('[data-testid="operator-notice"], [data-testid="import-notice"]')].at(-1) as
      HTMLElement | undefined);
  const cards = place.querySelector<HTMLElement>('[data-testid="status-cards"]')?.offsetHeight ?? 0;
  const notice = last?.offsetHeight ?? 0;
  if (!area || notice + cards === 0) return 0;
  const style = getComputedStyle(area);
  return notice + over + cards + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
}
