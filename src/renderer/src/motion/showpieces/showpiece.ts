import { create } from 'zustand';
import { livelyNow } from '../../ui/movement/motion';
import { consolePointerMotion30 } from '../../ui/buttons/use-console-motion';
import { moving31 } from '../answers/answers';
import { plain31 } from './brisk';
import { showAsked31 } from './show-asked';

/**
 * While the window builds itself as the opening goes (motion/showpieces/window-build.ts): after how many ms its words begin; null
 * at every other time. No hand has touched the window yet then, so none is asked for.
 */
export const useBuilding31 = create<{ words: number | null }>(() => ({ words: null }));

/**
 * Whether a small flourish may play now: a card that leans or fans out, words that unfold (alpha.31, the owner's
 * twenty). Only while nothing is live, on air or recorded, and never in a Black-out, so nothing takes the operator's eye in
 * a sabha (the owner, 23 Dec: "such design can cause issues while live sabha, distraction"); with a graphics chip, Moving
 * on Lively and no reduced motion, as the rest. Asked as the thing happens, never remembered. The small answers to a press
 * (a tick, a swapped icon, a menu opening) do not ask it: they are there live too.
 */
export function flourish31(): boolean {
  const asked = useBuilding31.getState().words === null ? consolePointerMotion30() : moving31(document);
  return !showAsked31() && asked && livelyNow();
}

/**
 * Whether a showpiece may play now: gold dust off a deleted row, confetti, a change of the whole window (the big effects
 * of the owner's photos). As a flourish, and never on a computer that draws slowly (<html data-perf>, render/warm-up/capability.ts:
 * Intel's own graphics, few cores, little memory, or no chip): these draw a large part of the window anew at every frame,
 * and there the work itself would wait for them. Nor on one that was seen to draw them in jumps (brisk.ts, plain31).
 */
export function showpiece31(): boolean {
  const perf = typeof document === 'undefined' ? undefined : document.documentElement.dataset['perf'];
  return perf !== 'light' && perf !== 'minimal' && !plain31() && flourish31();
}
