import { useEngine } from '../engine/engine-store';
import { showOn31 } from '../engine/show-on31';
import { useStream } from '../stream/stream-store';

/*
 * The pace of every light that moves by itself (alpha.31; the owner, 23 Dec 2026: "such design can cause issues while live
 * sabha, distraction"): whole while nothing is live, none while the show is on (engine/show-on31.ts), and eased between
 * the two, so a light slows down to rest where it is and goes on from there afterwards, with no jump.
 *
 * As something goes live nothing at all is done for half a second: the frames after a Next belong to the slide. Nothing
 * here draws a component again, and once a light rests, or moves at its whole pace, nothing here runs.
 */
export const PACE31 = { waitMs: 500, easeMs: 1500, stepMs: 84 } as const;

/** Tells `say` the pace now, from 0 (rests) to 1 (whole), and at each change of it. Returns the end of it. */
export function followPace31(say: (pace: number) => void): () => void {
  const wanted = () => (showOn31() ? 0 : 1);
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
  };
  const changed = () => {
    if (easing !== undefined) return;
    // Up and down again at once, or down and up (one thing taking another's place): the light never knew.
    if (wanted() === pace) {
      clearTimeout(waiting);
      waiting = undefined;
    } else
      waiting ??= setTimeout(() => {
        waiting = undefined;
        easing = setInterval(step, PACE31.stepMs);
      }, PACE31.waitMs);
  };
  say(pace);
  const stops = [useEngine.subscribe(changed), useStream.subscribe(changed)];
  return () => {
    for (const stop of stops) stop();
    clearTimeout(waiting);
    clearInterval(easing);
  };
}
