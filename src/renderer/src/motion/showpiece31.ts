import { getCurrentEngineState } from '../engine/engine-store';
import { somethingLive } from '../engine/something-live';
import { livelyNow } from '../ui/motion';
import { consolePointerMotion30 } from '../ui/use-console-motion30';

/**
 * Whether a small flourish may play now: a card that leans or fans out, words that unfold (alpha.31, the owner's
 * twenty). Only while nothing is live, so nothing takes the operator's eye in a sabha (the owner, 23 Dec: "such design
 * can cause issues while live sabha, distraction"); with a graphics chip, Moving on Lively and no reduced motion, as the
 * rest. Asked as the thing happens, never remembered. The small answers to a press (a tick, a swapped icon, a menu
 * opening) do not ask it: they are there live too.
 */
export function flourish31(): boolean {
  const state = getCurrentEngineState();
  return state !== null && !somethingLive(state.layers) && consolePointerMotion30() && livelyNow();
}

/**
 * Whether a showpiece may play now: gold dust off a deleted row, confetti, a change of the whole window (the big effects
 * of the owner's photos). As a flourish, and never on a computer that draws slowly (<html data-perf>, render/capability.ts:
 * Intel's own graphics, few cores, little memory, or no chip): these draw a large part of the window anew at every frame,
 * and there the work itself would wait for them.
 */
export function showpiece31(): boolean {
  const perf = typeof document === 'undefined' ? undefined : document.documentElement.dataset['perf'];
  return perf !== 'light' && perf !== 'minimal' && flourish31();
}
