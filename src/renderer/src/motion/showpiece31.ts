import { getCurrentEngineState } from '../engine/engine-store';
import { somethingLive } from '../engine/something-live';
import { streamLive31 } from '../stream/stream-store';
import { livelyNow } from '../ui/motion';
import { consolePointerMotion30 } from '../ui/use-console-motion30';

/**
 * Whether a showpiece may play now: gold dust off a deleted playlist, a burst, a card that tilts, words that unfold
 * (alpha.31, the owner's twenty and the big effects of their photos). Only while nothing is live, so nothing takes the
 * operator's eye in a sabha (the owner, 23 Dec: "such design can cause issues while live sabha, distraction"); with a
 * graphics chip, Moving on Lively and no reduced motion, as the rest. Asked as the thing happens, never remembered.
 * The small answers to a press (a tick, a swapped icon, a menu opening) do not ask it: they are there live too.
 */
export function showpiece31(): boolean {
  const state = getCurrentEngineState();
  // On air or recording is live too, with nothing in the hall (the lead, 23 Dec).
  return (
    state !== null &&
    !somethingLive(state.layers) &&
    !streamLive31() &&
    consolePointerMotion30() &&
    livelyNow()
  );
}
