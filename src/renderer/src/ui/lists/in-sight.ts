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

/** Whether a box is in what `list` shows (null, the window), or within so many `screenfuls` of it, as all stands now. */
function within(list: Element | null, screenfuls: number): (box: Element) => boolean {
  const { top, bottom } = list?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
  const ahead = (bottom - top) * screenfuls;
  return (box) => {
    const at = box.getBoundingClientRect();
    return at.height > 0 && at.bottom > top - ahead && at.top < bottom + ahead;
  };
}

/** The parts to be looked at closer: of those that stand in rows, the ones whose row `isNear`. */
type Among = (isNear: (box: Element) => boolean) => Iterable<Element>;

/**
 * The parts of `watcher` that stand in the rows of a long list, `root`: the rows are watched, a screenful further than
 * the parts, and only those parts whose row is near are watched themselves. The browser goes through all that is watched
 * several times a frame: with the 4,800 slides of a playlist of 300 rows, a fifth of what a turn of the wheel cost the
 * page. A row that is near all at once (the list opens, the row is moved) has its near parts told of then, not a frame
 * later.
 */
function inRows(
  rows: string,
  root: Element | null,
  screenfuls: number,
  watcher: IntersectionObserver,
  tell: (part: Element) => void,
) {
  const parts = new Map<Element, Set<Element>>();
  const near = new Set<Element>();
  const sight = new IntersectionObserver(
    (said) => {
      const come: Element[] = [];
      for (const { target, isIntersecting } of said) {
        if (isIntersecting === near.has(target)) continue;
        if (isIntersecting) near.add(target);
        else near.delete(target);
        for (const part of parts.get(target) ?? [])
          if (isIntersecting) {
            watcher.observe(part);
            come.push(part);
          } else watcher.unobserve(part);
      }
      if (come.length > 0) come.filter(within(root, screenfuls)).forEach(tell);
    },
    { root, rootMargin: `${String((screenfuls + 1) * 100)}% 0px` },
  );
  const alone = new Set<Element>();
  const among: Among = function* (isNear) {
    yield* alone;
    for (const [row, its] of parts) if (isNear(row)) yield* its;
  };
  return {
    among,
    observe: (part: Element): (() => void) => {
      const row = part.closest(rows);
      if (row === null) {
        alone.add(part);
        watcher.observe(part);
        return () => {
          alone.delete(part);
          watcher.unobserve(part);
        };
      }
      const its = parts.get(row) ?? new Set();
      if (its.size === 0) {
        parts.set(row, its);
        sight.observe(row);
      }
      its.add(part);
      if (near.has(row)) watcher.observe(part);
      return () => {
        its.delete(part);
        if (near.has(row)) watcher.unobserve(part);
        if (its.size > 0) return;
        parts.delete(row);
        near.delete(row);
        sight.unobserve(row);
      };
    },
    end: () => {
      sight.disconnect();
    },
  };
}

/**
 * Each time `list` has gone on by half a screenful, says through `jumped` which of the `watched` are in sight or half a
 * screenful from it. The watcher's word waits for a moment in which the page has nothing else to do, and a busy or an
 * older computer may have none before they are there.
 */
function followJumps(
  list: Element,
  watched: ReadonlyMap<Element, (inSight: boolean) => void>,
  among: Among,
  jumped: (say: () => void) => void,
): () => void {
  let was = list.scrollTop;
  const scrolled = () => {
    if (Math.abs(list.scrollTop - was) < list.clientHeight / 2) return;
    was = list.scrollTop;
    const isNear = within(list, 0.5);
    const near = [...among(isNear)].filter(isNear);
    if (near.length > 0)
      jumped(() => {
        for (const part of near) watched.get(part)?.(true);
      });
  };
  list.addEventListener('scroll', scrolled, { passive: true });
  return () => {
    list.removeEventListener('scroll', scrolled);
  };
}

/**
 * One watcher for all the parts of a grid, `ahead` of the part of it that is in sight (px). `grid` is the selector of
 * what scrolls round them, each such list in the window with a watcher of its own; null, the window. A busy page says
 * all that has been since it said last in one go, the oldest first: only the last word of each part is so now.
 * `ahead` as `screenfuls`: of whatever scrolls round the part, found by itself. With `jumped`, a list that has gone on by
 * half a screenful says what is near in that very frame, through `jumped`: the watcher itself is a frame late, or more.
 * `rows`: the selector of the list's rows, where each holds many of the parts.
 */
export function watching31(
  grid: string | null,
  ahead: number | { screenfuls: number; rows?: string; jumped?: (say: () => void) => void } = 0,
): Watching31 {
  const lists = new Map<
    Element | null,
    {
      watched: Map<Element, (inSight: boolean) => void>;
      observe: (part: Element) => () => void;
      end: () => void;
    }
  >();
  const watch = (root: Element | null) => {
    const watched = new Map<Element, (inSight: boolean) => void>();
    const say = (said: readonly Said[]) => {
      for (const [part, inSight] of new Map(said.map((one) => [one.target, one.isIntersecting])))
        watched.get(part)?.(inSight);
    };
    const margin = typeof ahead === 'number' ? `${String(ahead)}px` : `${String(ahead.screenfuls * 100)}%`;
    const watcher = new IntersectionObserver(say, { root, rootMargin: `${margin} 0px` });
    const { rows, screenfuls = 0, jumped } = typeof ahead === 'object' ? ahead : {};
    const held =
      rows === undefined
        ? null
        : inRows(rows, root, screenfuls, watcher, (part) => watched.get(part)?.(true));
    const unfollow =
      root !== null && jumped
        ? followJumps(root, watched, held?.among ?? (() => watched.keys()), jumped)
        : undefined;
    const one = {
      watched,
      observe:
        held?.observe ??
        ((part: Element) => {
          watcher.observe(part);
          return () => {
            watcher.unobserve(part);
          };
        }),
      end: () => {
        watcher.disconnect();
        held?.end();
        unfollow?.();
      },
    };
    lists.set(root, one);
    return one;
  };
  return (part, tell) => {
    const root = typeof ahead === 'object' ? scrollerOf(part) : grid === null ? null : part.closest(grid);
    const { watched, observe, end } = lists.get(root) ?? watch(root);
    watched.set(part, tell);
    const leave = observe(part);
    return () => {
      if (!watched.delete(part)) return;
      if (watched.size > 0) {
        // Of a list that is gone whole, the last one ends the watcher for all.
        if (root?.isConnected !== false) leave();
        return;
      }
      end();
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
