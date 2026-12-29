/** What a watcher says of one part: whether it is in sight, and which it is. */
type Said = Pick<IntersectionObserverEntry, 'isIntersecting' | 'target'>;

/** Says of `part` whether it is in sight, now and at every change. What comes back leaves off watching it. */
export type Watching31 = (part: Element, say: (inSight: boolean) => void) => () => void;

/**
 * What scrolls round `part`, nearest first; null, the page itself. A part that stands fixed over the page, or is in one
 * that does (a phone's picture looked at closer), is moved by nothing round that, and would never be said to be in it.
 */
function scrollerOf(part: Element): Element | null {
  if (getComputedStyle(part).position === 'fixed') return null;
  for (let round = part.parentElement; round; round = round.parentElement) {
    const { overflowY, position } = getComputedStyle(round);
    if (/auto|scroll/u.test(overflowY)) return round;
    if (position === 'fixed') return null;
  }
  return null;
}

/**
 * One watcher for all the parts of a grid, `ahead` of the part of it that is in sight (px). `grid` is the selector of
 * what scrolls round them, each such list in the window with a watcher of its own; null, the window. A busy page says
 * all that has been since it said last in one go, the oldest first: only the last word of each part is so now.
 * `ahead` as `screenfuls`: of whatever scrolls round the part, found by itself.
 */
export function watching31(grid: string | null, ahead: number | { screenfuls: number } = 0): Watching31 {
  const lists = new Map<
    Element | null,
    { watched: Map<Element, (inSight: boolean) => void>; watcher: IntersectionObserver }
  >();
  const watch = (root: Element | null) => {
    const watched = new Map<Element, (inSight: boolean) => void>();
    const say = (said: readonly Said[]) => {
      for (const [part, inSight] of new Map(said.map((one) => [one.target, one.isIntersecting])))
        watched.get(part)?.(inSight);
    };
    const margin = typeof ahead === 'number' ? `${String(ahead)}px` : `${String(ahead.screenfuls * 100)}%`;
    const watcher = new IntersectionObserver(say, { root, rootMargin: `${margin} 0px` });
    lists.set(root, { watched, watcher });
    return { watched, watcher };
  };
  return (part, tell) => {
    const root = typeof ahead === 'object' ? scrollerOf(part) : grid === null ? null : part.closest(grid);
    const { watched, watcher } = lists.get(root) ?? watch(root);
    watched.set(part, tell);
    watcher.observe(part);
    return () => {
      if (!watched.delete(part)) return;
      watcher.unobserve(part);
      if (watched.size > 0) return;
      watcher.disconnect();
      lists.delete(root);
    };
  };
}

/** Says once when `part` has come near, and is asked no more. What comes back leaves off waiting for it. */
export type Nearing31 = (part: Element, near: () => void) => () => void;
/** `watching31` for tiles that draw their picture as they come near, and not three thousand of them as the grid opens. */
export function nearing31(grid: string | null, ahead?: Parameters<typeof watching31>[1]): Nearing31 {
  const watching = watching31(grid, ahead);
  return (part, near) => {
    const leave = watching(part, (isNear) => {
      if (!isNear) return;
      leave();
      near();
    });
    return leave;
  };
}
