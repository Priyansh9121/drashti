import type { ClockStyle } from '../../../../shared/words/format';
import type { StageBox } from '../../../../shared/stage/stage-layouts';
import { stageClockText } from '../../../../shared/stage/stage-timer';
import { useTimeOfDay } from '../timer/useNow';

/**
 * A stage layout's clock box's time (Part A's review): as the box writes it (12 or 24 hours, the seconds;
 * otherwise as Drashti's computer writes the time), from the engine's time, read ten times a second as a timer
 * box is (StageTimerText), so every screen turns over within a tenth of a second of the others, its seconds too.
 * It was the layout's own four times a second, a quarter of a second apart at worst. Drawn again only when the
 * time it writes changes (sc-pout): once a second with its seconds, else once a minute.
 */
export function StageClockText({
  box,
  style,
}: {
  box: Pick<StageBox, 'hours' | 'seconds'>;
  /** Main's way of writing the time (Sessions 31–36, I18N-8), as the layout is given it. */
  style: ClockStyle | null | undefined;
}) {
  const now = useTimeOfDay(100, (at) => stageClockText(at, style, box));
  return (
    <span style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
      {stageClockText(now, style, box)}
    </span>
  );
}
