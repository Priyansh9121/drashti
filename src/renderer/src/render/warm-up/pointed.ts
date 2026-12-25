import { NOTHING_POINTED, type Pointed, sameClip } from '../../../../shared/playlists/point-ahead';

/*
 * What the operator is about to put up, as the main process says (on a node, as Main's says; main/playlists/point-ahead.ts): a deck
 * slide's first clip, a lower third, a timer. Heard by the page, not by what makes it ready, so a box drawn again (a
 * Preloader remounted, the stream's page starting to draw) still has what was said before. A page that does not ask
 * to hear it (the operator window's own LIVE, a phone's) has nothing pointed at.
 */

let pointed = NOTHING_POINTED;
const listeners = new Set<() => void>();
let hearing = false;

function heard(next: Pointed): void {
  // The clip stays the same object until it is another.
  pointed = sameClip(pointed.clip, next.clip) ? { ...next, clip: pointed.clip } : next;
  for (const listener of listeners) listener();
}

/** Hears it from now on, once a page, from the first who asks: for the page's whole life. */
export function hearPointing(): void {
  if (hearing) return;
  hearing = true;
  let heardChange = false;
  window.drashti.output.onPointed((next) => {
    heardChange = true;
    heard(next);
  });
  // Subscribe first; a change while the initial read is in flight takes precedence over its reply.
  void window.drashti.output.getPointed().then(
    (first) => {
      if (!heardChange) heard(first);
    },
    () => undefined,
  );
}

export const pointedNow = (): Pointed => pointed;

/** The stream's page says so of itself: what is pointed at the hall's makes ready before it (when-still.ts). */
let second = false;
export const hallGoesFirst = (): void => {
  second = true;
};
export const goesSecond = (): boolean => second;

/** `listener` called at each change, until what comes back is called. */
export function onPointed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
