import type { EngineState } from '../../../shared/engine/state';
import { tellShow31 } from '../motion/showpieces/show-asked';
import { coverTook31 } from './cover-took';
import { getCurrentEngineState, useEngine } from './engine-store';
import { somethingLive } from './something-live';

/**
 * Whether the show is up for the operator's eye (alpha.31): anything on the screens (somethingLive, which LIVE's badge
 * asks), Black-out, or a wallpaper pressed over a video or a camera. A wallpaper that stands there with nothing else, as
 * before a sabha, is no show.
 */
export const showUp31 = (state: EngineState): boolean =>
  state.blackout || coverTook31(state) || somethingLive(state.layers);

/** The same of the newest state, not the drawn one. Not known yet, as a window starts, counts as up. */
export function showUpNow31(): boolean {
  const state = getCurrentEngineState();
  return state === null || showUp31(state);
}

/** For a window with the engine and without the stream, whose bridge it does not have (preload/page-groups.ts). */
export function tellShowUp31(): void {
  tellShow31(showUpNow31, (changed) => {
    useEngine.subscribe(changed);
  });
}
