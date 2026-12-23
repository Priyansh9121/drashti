import { useEffect, useState } from 'react';
import { changesAt, type TimerState } from '../../../shared/timers';
import { engineNow, onClockJump } from './clock';

/** The longest a Timer waits before it looks at its time again (a countdown to a time at midnight, say). */
const LOOK_AGAIN_MS = 60_000;

/**
 * The engine's time, drawn again as the timer's time changes, and at once when the clock jumps. A new timer
 * state (started, paused, reset) draws with the time last drawn, which shows what it shows now: nothing it
 * shows has changed since (it is drawn again at every change). With null nothing is asked for: the time it was first
 * drawn at stays.
 */
export function useTimerNow(timer: TimerState | undefined | null): number {
  const [now, setNow] = useState(() => engineNow());
  useEffect(() => {
    if (timer === null) return;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const plan = () => {
      clearTimeout(wait);
      const at = engineNow();
      const next = timer ? changesAt(timer, at) : null;
      const ms = next === null ? LOOK_AGAIN_MS : Math.min(LOOK_AGAIN_MS, next - at + 1);
      // eslint-disable-next-line no-restricted-syntax -- only asks for a new drawing: the time it draws is the engine's (engineNow)
      wait = setTimeout(tick, Math.max(0, ms));
    };
    const tick = () => {
      setNow(engineNow());
      plan();
    };
    plan();
    const off = onClockJump(tick);
    return () => {
      clearTimeout(wait);
      off();
    };
  }, [timer]);
  return now;
}
