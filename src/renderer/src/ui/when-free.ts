/*
 * A gallery's pictures are drawn one after another, as the window is free: a first picture can take some 40 ms (more on
 * an old computer), and the gallery opens without waiting for any of them.
 */
const waiting = new Set<() => void>();
let asked = 0;
function drawSome(time: IdleDeadline): void {
  asked = 0;
  for (const job of waiting) {
    waiting.delete(job);
    job();
    if (time.timeRemaining() < 6) break;
  }
  if (waiting.size > 0) asked = requestIdleCallback(drawSome, { timeout: 150 });
}
/** Does `job` when the window is free, after those asked before it; what comes back takes it off the list again. */
export function whenFree(job: () => void): () => void {
  waiting.add(job);
  asked ||= requestIdleCallback(drawSome, { timeout: 150 });
  return () => {
    waiting.delete(job);
  };
}
