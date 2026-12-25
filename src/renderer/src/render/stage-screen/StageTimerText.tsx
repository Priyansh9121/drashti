import { useContext } from 'react';
import type { StageBox } from '../../../../shared/stage/stage-layouts';
import {
  FLASH_DIM,
  flashDimmed,
  stageTimerColor,
  stageTimerText,
} from '../../../../shared/stage/stage-timer';
import { changesAt, type TimerState, zeroAt } from '../../../../shared/messages-and-timers/timers';
import { engineNow } from '../timer/clock';
import { ClockStyleContext } from '../timer/clock-style';
import { useNow } from '../timer/useNow';

/**
 * A timer as a stage layout's timer box shows it (Session 54): in the box's format, in its warning colour from its
 * time left and its colour when over at 0:00 and past it, its words dimmed in turn as it flashes at 0:00, all
 * from the engine's time (shared/stage/stage-timer.ts), so every stage page draws it alike. Redrawn ten times a second,
 * as TimerText is, so every window turns over within a tenth of a second of the others; a box with none of these
 * settings draws exactly as TimerText does. A timer no longer in Timers shows --:--. Drawn again only when what it
 * shows changes, its time, colour or flash (sc-pout): never while its timer is stopped or paused.
 */
export function StageTimerText({
  box,
  timer,
}: {
  box: Pick<StageBox, 'format' | 'warn' | 'overColor' | 'flash'>;
  timer: TimerState | undefined;
}) {
  // A clock in Main's way of writing the time (Sessions 31–36, I18N-8).
  const style = useContext(ClockStyleContext);
  const at = engineNow();
  const now = useNow(
    100,
    (t) =>
      `${timer ? stageTimerText(timer, t, style, box.format) : '--:--'}\n${String(stageTimerColor(box, timer, t))}\n${String(box.flash === true && flashDimmed(timer, t))}`,
    // Its time moves while it runs (a countdown to a time, always); its flash for a while after 0:00.
    timer !== undefined &&
      (changesAt(timer, at) !== null || (box.flash === true && zeroAt(timer, at) !== null)),
  );
  const color = stageTimerColor(box, timer, now);
  const dim = box.flash === true && flashDimmed(timer, now);
  return (
    <span
      data-timer={timer?.id ?? ''}
      data-timer-color={color ?? undefined}
      data-flash={dim ? 'dim' : undefined}
      style={{
        fontVariantNumeric: 'tabular-nums',
        ...(color === null ? {} : { color }),
        ...(dim ? { opacity: FLASH_DIM } : {}),
      }}
    >
      {timer ? stageTimerText(timer, now, style, box.format) : '--:--'}
    </span>
  );
}
