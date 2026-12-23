/** What a watcher says of one part: whether it is in sight, and which it is. */
type Said = Pick<IntersectionObserverEntry, 'isIntersecting' | 'target'>;

/**
 * Whether the one part a watcher watches is in sight. A busy page says all that has been since it said last in one go,
 * the oldest first: only the last of it is so now.
 */
export const inSight31 = (said: readonly Pick<Said, 'isIntersecting'>[]): boolean =>
  said.at(-1)?.isIntersecting ?? false;

/** Says of `part` whether it is in sight, now and at every change. What comes back leaves off watching it. */
export type Watching31 = (part: Element, say: (inSight: boolean) => void) => () => void;
/**
 * One watcher for all the parts of a grid, `ahead` of the part of it that is in sight (px). `grid` is the selector of
 * what scrolls round them; null, the window. A busy page says all that has been since it said last in one go, the
 * oldest first: only the last word of each part is so now.
 */
export function watching31(grid: string | null, ahead = 0): Watching31 {
  const watched = new Map<Element, (inSight: boolean) => void>();
  let watcher: IntersectionObserver | null = null;
  const say = (said: readonly Said[]) => {
    for (const [part, inSight] of new Map(said.map((one) => [one.target, one.isIntersecting])))
      watched.get(part)?.(inSight);
  };
  return (part, tell) => {
    watcher ??= new IntersectionObserver(say, {
      root: grid === null ? null : part.closest(grid),
      rootMargin: `${String(ahead)}px 0px`,
    });
    watched.set(part, tell);
    watcher.observe(part);
    return () => {
      watched.delete(part);
      watcher?.unobserve(part);
      if (watched.size > 0) return;
      watcher?.disconnect();
      watcher = null;
    };
  };
}

/** Says once when `part` has come near, and is asked no more. What comes back leaves off waiting for it. */
export type Nearing31 = (part: Element, near: () => void) => () => void;
/** `watching31` for tiles that draw their picture as they come near, and not three thousand of them as the grid opens. */
export function nearing31(grid: string | null, ahead = 0): Nearing31 {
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
