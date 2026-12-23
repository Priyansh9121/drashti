import { getCurrentEngineState, useEngine } from '../engine/engine-store';
import { showOn31 } from '../engine/show-on31';
import { useStream } from '../stream/stream-store';

/*
 * The pace of every light that moves by itself (alpha.31; the owner, 23 Dec 2026: "such design can cause issues while live
 * sabha, distraction"): whole while nothing is live, none while the show is on (engine/show-on31.ts), and eased between
 * the two, so a light slows down to rest where it is and goes on from there afterwards, with no jump.
 *
 * Afterwards is once nothing has been live for five minutes on end: between two kirtans, with the screens cleared, the
 * sabha is still on, and the operator is looking for the next. Before anything was live at all the lights move.
 *
 * As something goes live nothing at all is done for half a second: the frames after a Next belong to the slide. Nothing
 * here draws a component again, and once a light rests, or moves at its whole pace, nothing here runs: of the five minutes
 * there is one timer for each light, and none for one that is not there (another colour, a hidden window).
 */
export const PACE31 = { waitMs: 500, easeMs: 1500, stepMs: 84, restMs: 5 * 60_000 } as const;

/** When the show was last on, by the computer's clock: Infinity while it is, -Infinity before it ever was. */
let lastOn = -Infinity;
function look(): void {
  // Not known yet, as the window starts: the lights rest (show-up31.ts), but nothing was live for that.
  if (getCurrentEngineState() === null) return;
  if (showOn31()) lastOn = Infinity;
  else if (lastOn === Infinity) lastOn = Date.now();
}
// With no light to pace too: one that comes later, with another colour, rests as long as the others would have.
useEngine.subscribe(look);
useStream.subscribe(look);

/** How much of the five minutes is left, in ms. Should the clock be put back meanwhile, they are counted from then. */
function restLeft(): number {
  look();
  const now = Date.now();
  if (lastOn !== Infinity) lastOn = Math.min(lastOn, now);
  return Math.max(0, lastOn + PACE31.restMs - now);
}

/** Tells `say` the pace now, from 0 (rests) to 1 (whole), and at each change of it. Returns the end of it. */
export function followPace31(say: (pace: number) => void): () => void {
  const wanted = () => (showOn31() || restLeft() > 0 ? 0 : 1);
  let pace: number = wanted();
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let easing: ReturnType<typeof setInterval> | undefined;
  const step = () => {
    const to = wanted();
    const by = PACE31.stepMs / PACE31.easeMs;
    pace = to === 1 ? Math.min(1, pace + by) : Math.max(0, pace - by);
    if (pace === to) {
      clearInterval(easing);
      easing = undefined;
    }
    say(pace);
    // Cleared again while it slowed down: its five minutes run already.
    changed();
  };
  const changed = () => {
    if (easing !== undefined) return;
    if (wanted() === pace) {
      clearTimeout(waiting);
      waiting = undefined;
      // At rest with nothing live: looked at again once that has been so for long enough.
      if (pace === 0 && !showOn31())
        waiting = setTimeout(() => {
          waiting = undefined;
          changed();
        }, restLeft());
    } else
      waiting ??= setTimeout(() => {
        waiting = undefined;
        easing = setInterval(step, PACE31.stepMs);
      }, PACE31.waitMs);
  };
  say(pace);
  const stops = [useEngine.subscribe(changed), useStream.subscribe(changed)];
  changed();
  return () => {
    for (const stop of stops) stop();
    clearTimeout(waiting);
    clearInterval(easing);
  };
}
