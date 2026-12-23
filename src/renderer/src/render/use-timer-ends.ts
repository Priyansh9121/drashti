import { AUDIENCE_TIMER_FADE_MS, playsItsEnd, timerFadesAt } from '../../../shared/audience-timer';
import type { EngineState } from '../../../shared/engine/state';
import { engineNow } from './clock';
import { useNow } from './useNow';

/**
 * Whether the end of an animated timer still plays on the screens (alpha.31): its timer went by itself at zero, so
 * nothing is up, yet Clear all has it to take away. Drawn again as it is over.
 */
export function useTimerEnds(state: EngineState | null): boolean {
  const off = state?.timerOff ?? null;
  const plays =
    state !== null &&
    off !== null &&
    playsItsEnd(
      state.timers.find((t) => t.id === off.layer.timerId),
      off.at,
    );
  const until = plays ? timerFadesAt(state, off) + AUDIENCE_TIMER_FADE_MS : 0;
  useNow(250, (at) => String(at < until), engineNow() < until);
  return engineNow() < until;
}
