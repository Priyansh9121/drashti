import { useState } from 'react';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { useEngine } from '../../engine/engine-store';
import { TimerText } from '../../render/timer/TimerText';
import { Button } from '../../ui/buttons/Button';
import { Field, Select } from '../../ui/panels/Field';
import { Monitor } from '../../ui/drawing/icons';
import { aboutToShow } from '../live/about-to-show';
import { dispatch } from '../actions';
import { TimerKeys } from './TimerKeys';

/*
 * A timer for the audience from the Stage screen panel (Session 55, Part 15), as Timers has it: which timer, its time,
 * Start (or Pause, or Stop for a clock or a countdown to a time, which count by the clock), Reset, and Show for the
 * audience or Hide. The one up is chosen while it is up.
 */

const NO_TIMERS: TimerState[] = [];

export function AudienceTimerControls() {
  const timers = useEngine((s) => s.state?.timers) ?? NO_TIMERS;
  const up = useEngine((s) => s.state?.layers.timer?.timerId ?? null);
  const [picked, setPicked] = useState<string | null>(null);
  if (timers.length === 0) return null;
  const id = up ?? (picked !== null && timers.some((t) => t.id === picked) ? picked : (timers[0]?.id ?? ''));
  const t = timers.find((x) => x.id === id);
  if (!t) return null;
  const shown = up === t.id;
  return (
    <div
      data-testid="stage-audience-timer"
      className="space-y-1.5 rounded-md border border-line bg-panel-2 p-2"
      {...aboutToShow({ timerId: t.id })}
    >
      <div className="flex items-end gap-2">
        <Field label="Timer for the audience" className="min-w-0 flex-1">
          <Select
            aria-label="Timer for the audience"
            value={t.id}
            onChange={(e) => {
              setPicked(e.target.value);
            }}
          >
            {timers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        <span className="pb-1.5 font-bold tabular-nums">
          <TimerText timer={t} />
        </span>
      </div>
      <div data-tool-keys31="" className="flex flex-wrap items-center gap-1">
        <TimerKeys timer={t} />
        <Button
          size="sm"
          icon={Monitor}
          variant={shown ? 'live' : 'secondary'}
          instant
          className="ml-auto"
          onClick={() =>
            void dispatch(
              shown ? { type: 'hideAudienceTimer' } : { type: 'showAudienceTimer', timerId: t.id },
            )
          }
        >
          {shown ? 'Hide' : 'Show for the audience'}
        </Button>
      </div>
    </div>
  );
}
