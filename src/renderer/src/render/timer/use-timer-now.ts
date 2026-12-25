import { useEffect, useState } from 'react';
import { flashStepAt } from '../../../../shared/stage/stage-timer';
import { changesAt, type TimerState } from '../../../../shared/messages-and-timers/timers';
import { engineNow, onClockJump } from './clock';

/** The longest a Timer waits before it looks at its time again (a countdown to a time at midnight, say). */
const LOOK_AGAIN_MS = 60_000;

/**
 * The engine's time, read at every drawing: a timer that ran out while the link was away shows its end. Drawn again as
 * the timer's time changes, at each step of its flash at zero (`flash`: its time stands still then), and at once when the
 * clock jumps. With null nothing is asked for.
 */
export function useTimerNow(timer: TimerState | undefined | null, flash = false): number {
  const [draws, draw] = useState(0);
  const now = engineNow();
  useEffect(() => {
    if (timer === null) return;
    const again = () => {
      draw((was) => was + 1);
    };
    // From the time drawn, so nothing that changed since is missed.
    const next = Math.min(
      (timer && changesAt(timer, now)) ?? Infinity,
      (flash ? flashStepAt(timer, now) : null) ?? Infinity,
    );
    // eslint-disable-next-line no-restricted-syntax -- only asks for a new drawing: the time it draws is the engine's (engineNow)
    const wait = setTimeout(again, Math.min(LOOK_AGAIN_MS, Math.max(0, next - engineNow() + 1)));
    const off = onClockJump(again);
    return () => {
      clearTimeout(wait);
      off();
    };
    // Each drawing plans the next one, one at the same time too (a clock late to turn, or held).
  }, [timer, flash, now, draws]);
  return now;
}
