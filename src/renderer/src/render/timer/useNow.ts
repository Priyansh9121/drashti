import { useEffect, useRef, useState } from 'react';
import { wallAhead } from '../../../../shared/messages-and-timers/wall-clock';
import { engineNow, onClockJump } from './clock';

/**
 * The engine's time now, redrawn every `everyMs`, and at once when the clock jumps (held, or its offset set).
 *
 * With `shows` (what the caller draws at a time, as text): still read every `everyMs`, but drawn again only when what
 * it shows changes (sc-pout, E198), so a running timer is drawn once a second, as soon after its second turns as
 * before, not ten times. With `moves` false nothing it shows changes by itself (a stopped timer): nothing is read until
 * the clock jumps or its own new drawing (its timer started) says it moves.
 */
export function useNow(everyMs = 1000, shows?: (now: number) => string, moves = true): number {
  const [now, setNow] = useState(() => engineNow());
  // The time last drawn, and what is drawn from a time (each drawing's own).
  const drawn = useRef(now);
  const read = useRef(shows);
  useEffect(() => {
    read.current = shows;
  });
  useEffect(() => {
    const draw = (at: number) => {
      drawn.current = at;
      setNow(at);
    };
    const tick = () => {
      const at = engineNow();
      const what = read.current;
      if (what && what(at) === what(drawn.current)) return;
      draw(at);
    };
    const off = onClockJump(() => {
      draw(engineNow());
    });
    if (!moves) return off;
    // eslint-disable-next-line no-restricted-syntax -- only asks for a new drawing: the time it draws is the engine's (engineNow)
    const t = setInterval(tick, everyMs);
    return () => {
      clearInterval(t);
      off();
    };
  }, [everyMs, moves]);
  // One that does not move may have stopped since the time last drawn: a timer that ran out while the link was away.
  return moves ? now : engineNow();
}

/** The time of day now, as useNow gives the show's: what a clock or a date is written from (shared/messages-and-timers/wall-clock.ts). */
export function useTimeOfDay(everyMs = 1000, shows?: (now: number) => string): number {
  return useNow(everyMs, shows && ((at) => shows(at + wallAhead()))) + wallAhead();
}
