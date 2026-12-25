import { useState } from 'react';
import {
  AUDIENCE_TIMER_FADE_MS,
  playsItsEnd,
  timerFadesAt,
} from '../../../../shared/messages-and-timers/audience-timer';
import type { EngineState } from '../../../../shared/engine/state';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { engineNow } from './clock';
import { useNow } from './useNow';

/**
 * The timer just taken off, as it was then: reset for the next time, changed or started again while its end plays, the
 * hall still sees that end whole.
 */
export function useAsItWent(
  off: EngineState['timerOff'],
  timers: readonly TimerState[],
): TimerState | undefined {
  const [went, setWent] = useState<{ at: number; timer: TimerState | undefined } | null>(null);
  if (!off) return undefined;
  if (went?.at === off.at) return went.timer;
  const timer = timers.find((t) => t.id === off.layer.timerId);
  setWent({ at: off.at, timer });
  return timer;
}

/**
 * Whether the end of an animated timer still plays on the screens (alpha.31): its timer went by itself at zero, so
 * nothing is up, yet Clear all has it to take away. Drawn again as it is over.
 */
export function useTimerEnds(state: EngineState | null): boolean {
  const off = state?.timerOff ?? null;
  const timer = useAsItWent(off, state?.timers ?? []);
  const plays = state !== null && off !== null && timer !== undefined && playsItsEnd(timer, off.at);
  const until = plays
    ? timerFadesAt({ layers: state.layers, timers: [timer] }, off) + AUDIENCE_TIMER_FADE_MS
    : 0;
  useNow(250, (at) => String(at < until), engineNow() < until);
  return engineNow() < until;
}
