/*
 * A window made larger or smaller by the system (a zoom, full screen) or by a hand at its edge takes a new size at each
 * frame, and an Intel Mac waits for the page at every one of them: what is dear to draw anew waits until the window has
 * kept one size this long (ms).
 */
const STILL_MS = 200;

let sizedAt = -Infinity;
let timer: ReturnType<typeof setTimeout> | undefined;
const waiting = new Set<() => void>();

const rested = () => {
  timer = undefined;
  const due = [...waiting];
  waiting.clear();
  for (const then of due) then();
};
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function')
  window.addEventListener('resize', () => {
    sizedAt = performance.now();
    if (waiting.size === 0) return;
    clearTimeout(timer);
    timer = setTimeout(rested, STILL_MS);
  });

/** `then` once the window's size stands still; null when it does, and `then` is not kept. Returns how to forget it. */
export function onceWindowStill(then: () => void): (() => void) | null {
  const left = sizedAt + STILL_MS - performance.now();
  if (left <= 0) return null;
  waiting.add(then);
  timer ??= setTimeout(rested, left);
  return () => {
    waiting.delete(then);
  };
}
