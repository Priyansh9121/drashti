/** What a watcher says of one part: whether it is in sight, and which it is. */
type Said = Pick<IntersectionObserverEntry, 'isIntersecting' | 'target'>;

/**
 * Whether the one part a watcher watches is in sight. A busy page says all that has been since it said last in one go,
 * the oldest first: only the last of it is so now.
 */
export const inSight31 = (said: readonly Pick<Said, 'isIntersecting'>[]): boolean =>
  said.at(-1)?.isIntersecting ?? false;

/** Says once when `part` has come near, and is asked no more. What comes back leaves off waiting for it. */
export type Nearing31 = (part: Element, near: () => void) => () => void;
/**
 * One watcher for all the tiles of a grid, `ahead` of the part of it that is in sight (px): a tile draws its picture as
 * it comes near, and not three thousand of them as the grid opens. `grid` is the selector of what scrolls round them;
 * each such list in the window has a watcher of its own.
 */
export function nearing31(grid: string, ahead: number): Nearing31 {
  const grids = new Map<
    Element | null,
    { waiting: Map<Element, () => void>; watcher: IntersectionObserver }
  >();
  const leave = (root: Element | null, part: Element) => {
    const its = grids.get(root);
    if (!its?.waiting.delete(part)) return;
    its.watcher.unobserve(part);
    if (its.waiting.size > 0) return;
    its.watcher.disconnect();
    grids.delete(root);
  };
  const watch = (root: Element | null) => {
    const waiting = new Map<Element, () => void>();
    const say = (said: readonly Said[]) => {
      for (const [part, isNear] of new Map(said.map((one) => [one.target, one.isIntersecting]))) {
        const near = waiting.get(part);
        if (!isNear || !near) continue;
        leave(root, part);
        near();
      }
    };
    const watcher = new IntersectionObserver(say, { root, rootMargin: `${String(ahead)}px 0px` });
    grids.set(root, { waiting, watcher });
    return { waiting, watcher };
  };
  return (part, near) => {
    const root = part.closest(grid);
    const { waiting, watcher } = grids.get(root) ?? watch(root);
    waiting.set(part, near);
    watcher.observe(part);
    return () => leave(root, part);
  };
}
