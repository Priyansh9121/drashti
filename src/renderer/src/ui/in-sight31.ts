/**
 * Whether the one part a watcher watches is in sight. A busy page says all that has been since it said last in one go,
 * the oldest first: only the last of it is so now.
 */
export const inSight31 = (said: readonly Pick<IntersectionObserverEntry, 'isIntersecting'>[]): boolean =>
  said.at(-1)?.isIntersecting ?? false;
