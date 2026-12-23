import { useState } from 'react';

/*
 * Of a list in a new order React leaves alone each row that stood after all those before it, and takes every other out
 * of the page and puts it in again. So a row brought from the end of a playlist to its start stayed where it was, and
 * the 299 it went past were put in again with their 6,000 slides, styled and laid out from nothing: four seconds with
 * no answer (alpha.31). Under a new key that one row is made anew in its new place, and no other is touched.
 */

/** A row made anew costs about as much as three put in again. */
const ANEW = 3;
/** Below so many rows and slides put in again there is nothing to save: every row stays the one it is. */
const WORTH = 100;

/**
 * The rows to make anew for the order `now` after `was`: those brought up, where the ones they go past hold far more
 * than they do. `size`: how many rows a row is, with its slides' under it.
 */
export function broughtUp(
  was: readonly string[],
  now: readonly string[],
  size: (id: string) => number,
): ReadonlySet<string> {
  const still = new Set(now);
  const before = new Map(was.filter((id) => still.has(id)).map((id, i) => [id, i]));
  const kept = now.filter((id) => before.has(id));
  const all = (ids: readonly string[]) => ids.reduce((sum, id) => sum + size(id), 0);
  /** What React puts in again of `ids`. */
  const again = (ids: readonly string[]) => {
    let last = -1;
    return all(
      ids.filter((id) => {
        const at = before.get(id) ?? 0;
        if (at < last) return true;
        last = at;
        return false;
      }),
    );
  };
  const up = new Set(kept.filter((id, i) => i < (before.get(id) ?? 0)));
  const saved = again(kept) - again(kept.filter((id) => !up.has(id)));
  return saved > WORTH + ANEW * all([...up]) ? up : new Set();
}

interface Keyed {
  readonly ids: readonly string[];
  /** How often each row has been made anew. */
  readonly times: ReadonlyMap<string, number>;
}

/** How often each row of the list `ids` has been made anew, for its key: 0 but for those brought far up. */
export function useRowTimes(ids: readonly string[], size: (id: string) => number): (id: string) => number {
  const [was, setWas] = useState<Keyed>({ ids, times: new Map() });
  let now = was;
  if (was.ids !== ids) {
    const up = broughtUp(was.ids, ids, size);
    const times = new Map(was.times);
    for (const id of up) times.set(id, (times.get(id) ?? 0) + 1);
    now = { ids, times: up.size === 0 ? was.times : times };
    setWas(now);
  }
  return (id) => now.times.get(id) ?? 0;
}
