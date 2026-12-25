import { useContext } from 'react';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { changesAt, formatTimer } from '../../../../shared/messages-and-timers/timers';
import { engineNow } from './clock';
import { useNow } from './useNow';
import { ClockStyleContext } from './clock-style';

/**
 * A timer's time, worked out in this window from the shared clock (the
 * engine only sends start, pause and reset). Read ten times a second, so
 * every window turns over within a tenth of a second of the others, and
 * drawn again only when the time it shows changes (sc-pout): once a second
 * while it runs, never while it is stopped or paused.
 */
export function TimerText({ timer }: { timer: TimerState | undefined }) {
  // A clock in Main's way of writing the time (Sessions 31–36, I18N-8).
  const style = useContext(ClockStyleContext);
  const now = useNow(
    100,
    timer ? (at) => formatTimer(timer, at, style) : undefined,
    timer !== undefined && changesAt(timer, engineNow()) !== null,
  );
  return (
    <span data-timer={timer?.id ?? ''} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {timer ? formatTimer(timer, now, style) : '--:--'}
    </span>
  );
}
