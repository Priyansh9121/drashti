import { openToolEditor } from '../tools/tool-windows';
import { useState } from 'react';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { TIMER_KIND_NAMES } from '../../../../shared/messages-and-timers/timers';
import { useEngine } from '../../engine/engine-store';
import { TimerText } from '../../render/timer/TimerText';
import { Button } from '../../ui/buttons/Button';
import { Field } from '../../ui/panels/Field';
import { CalendarDays, Monitor, Plus, Timer } from '../../ui/drawing/icons';
import { START_COUNTDOWN_NAME } from '../../../../shared/messages-and-timers/timer-look';
import { TimerKeys } from './TimerKeys';
import { openCalendar } from '../../calendar/calendar-store';
import { LIVE_SECTION, Panel } from '../../ui/panels/Panel';
import { insetCard } from '../../ui/lists/cards';
import { TOOL_ROW } from '../tools/tool-row';
import { chunk31 } from '../../ui/chunk';
import { cx } from '../../ui/drawing/cx';
import { LineFigure } from '../../ui/drawing/LineFigure';
import { EmptyState } from '../../ui/panels/States';
import { Truncate } from '../../ui/lists/Truncate';
import { useRowsDrawn } from '../../ui/lists/rows-drawn';
import { aboutToShow } from '../live/about-to-show';
import { dispatch } from '../actions';
import { useOperateOnly } from '../../simple/simple-features-store';

const NO_TIMERS: TimerState[] = [];

export const timerLook = chunk31(() => import('./TimerLookDialog'));
const TimerLookDialog = timerLook.part((m) => m.TimerLookDialog);
export const timeField = chunk31(() => import('../../ui/numbers/TimeInput'));
const TimeInput = timeField.part((m) => m.TimeInput);

/**
 * One card a timer, as a message has (alpha.31): its name and time, then its keys in words: Start (or Pause, or Stop for a
 * clock), Reset, Show for the audience, its look, and Edit for the rest. Show for the audience (Session 55, Part 15)
 * puts the timer up on the hall's screens in its own look (How it looks for the audience…: full screen or a corner, over the
 * wallpaper or over what is up, and the rest); pressed again (Hide), or Clear all, takes it off. Before, Show on the
 * screens put it up alone in the slide's place (the engine's showTimer still does, for the API).
 */
function TimerRow({ t, shown, onLook }: { t: TimerState; shown: boolean; onLook: () => void }) {
  // In Simple Mode (alpha.22, Timers chosen for it): Start, Pause, Reset, Show and Hide; its look and Edit stay Pro
  // Mode's.
  const operateOnly = useOperateOnly();
  return (
    <li
      data-testid="timer-row"
      data-timer-id={t.id}
      data-running={t.startedAt !== null ? 'true' : undefined}
      // A tool's row (ui/lists/cards.ts): how it answers the pointer is tools/layout-tools.css's.
      data-tool-row=""
      // relative: its words for a screen reader (sr-only, absolute) stay inside the scrolling column.
      className={cx(TOOL_ROW, 'relative space-y-1.5 px-2.5 py-2')}
      {...aboutToShow({ timerId: t.id })}
    >
      <div className="flex items-center gap-2">
        <Truncate text={t.name} className="flex-1 text-sm font-medium" />
        <span className="sr-only">, {TIMER_KIND_NAMES[t.kind]}</span>
        <span className="font-bold tabular-nums" data-testid="timer-value">
          <TimerText timer={t} />
        </span>
      </div>
      {/* All five on one line in the narrowest column: Edit fell under the others by a pixel or two. */}
      <div data-tool-keys="" className="flex flex-wrap gap-1 [&>button]:px-1.5">
        <TimerKeys timer={t} />
        <Button
          size="sm"
          icon={Monitor}
          variant={shown ? 'live' : 'ghost'}
          aria-label={shown ? undefined : 'Show for the audience'}
          data-testid="timer-show"
          instant
          onClick={() =>
            void dispatch(
              shown ? { type: 'hideAudienceTimer' } : { type: 'showAudienceTimer', timerId: t.id },
            )
          }
        >
          {shown ? 'Hide' : 'Show'}
        </Button>
        {!operateOnly && (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              aria-label="Style: how it looks for the audience…"
              title="How it looks for the audience…"
              data-testid="timer-look-open"
              onClick={onLook}
            >
              Style…
            </Button>
            {/* Edit opens its own small window (alpha.28, P11), as a lower third's opens the studio. */}
            <Button variant="ghost" size="sm" onClick={() => void openToolEditor('timers', t.id)}>
              Edit
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

/**
 * Countdown to the start (Session 55, Part 15): the sabha's time, a countdown over the wallpaper on the audience and
 * the stage, gone by itself at zero. Its one timer is made, or changed to this time, and shown.
 */
function StartCountdown({ onDone }: { onDone: () => void }) {
  const timers = useEngine((s) => s.state?.timers) ?? NO_TIMERS;
  const q = timers.find((t) => t.name === START_COUNTDOWN_NAME);
  const up = useEngine((s) => s.state?.layers.timer?.timerId ?? null);
  const [at, setAt] = useState(q?.targetTime ?? '19:30');
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      data-testid="start-countdown"
      // An inset card (ui/lists/cards.ts; ui29 audit X2), its edge the solid line (X10: a see-through accent fell under 3:1).
      {...insetCard('space-y-2')}
      onSubmit={(e) => {
        e.preventDefault();
        void window.drashti.timers.startCountdown(at).then((r) => {
          if (r.ok) onDone();
          else setProblem(r.message);
        });
      }}
    >
      <p className="text-xs text-muted">
        A countdown to the sabha’s time over the wallpaper, on the audience and the stage. It goes by itself
        at zero.
      </p>
      <Field label="The sabha’s time" layout="inline" className="flex-wrap">
        <TimeInput data-testid="sabha-time" value={at} onChange={setAt} />
      </Field>
      {problem && (
        <p role="alert" className="text-xs text-warning-fg">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" size="sm" instant>
          Show the countdown
        </Button>
        {up !== null && up === q?.id && (
          <Button
            size="sm"
            instant
            onClick={() => {
              void dispatch({ type: 'hideAudienceTimer' }).then(onDone);
            }}
          >
            Hide the countdown
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Countdowns, count-ups, countdowns to a time of day and clocks: start, pause, reset, edit, show. */
export function TimersPanel() {
  const timers = useEngine((s) => s.state?.timers) ?? NO_TIMERS;
  // The timer up for the audience, if one is (Session 55).
  const alone = useEngine((s) => s.state?.layers.timer?.timerId ?? null);
  const [looking, setLooking] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // Simple Mode's (alpha.22): the timers run and shown, and Countdown to the start; the calendar, making a timer and
  // changing one stay Pro Mode's.
  const operateOnly = useOperateOnly();
  const lookAt = timers.find((t) => t.id === looking);
  // Running timers first (Session 26a), the rest in their order.
  const rows = [...timers.filter((t) => t.startedAt !== null), ...timers.filter((t) => t.startedAt === null)];
  const drawn = useRowsDrawn(
    'timers',
    rows.length,
    rows.findIndex((t) => t.id === alone),
  );
  return (
    <Panel
      help="timers"
      title="Timers"
      icon={Timer}
      {...LIVE_SECTION}
      remember="timers"
      data-testid="timers"
      bodyClassName="space-y-2 px-3 pt-0.5 pb-3"
      actions={
        operateOnly ? undefined : (
          <>
            <Button
              variant="ghost"
              size="sm"
              icon={CalendarDays}
              data-testid="open-calendar"
              onClick={() => openCalendar()}
            >
              Calendar
            </Button>
            <Button variant="ghost" size="sm" icon={Plus} onClick={() => void openToolEditor('timers', null)}>
              New timer
            </Button>
          </>
        )
      }
    >
      <Button
        size="sm"
        variant="secondary"
        icon={Timer}
        className="w-full"
        aria-expanded={starting}
        onClick={() => {
          setStarting((s) => !s);
        }}
      >
        Countdown to the start…
      </Button>
      {starting && (
        <StartCountdown
          onDone={() => {
            setStarting(false);
          }}
        />
      )}
      {lookAt && (
        <TimerLookDialog
          timer={lookAt}
          onClose={() => {
            setLooking(null);
          }}
        />
      )}
      <ul className="space-y-1">
        {rows.slice(0, drawn).map((t) => (
          <TimerRow
            key={t.id}
            t={t}
            shown={alone === t.id}
            onLook={() => {
              setLooking(t.id);
            }}
          />
        ))}
      </ul>
      {timers.length === 0 && (
        <EmptyState figure={<LineFigure name="clock" />} title="No timers yet" compact first>
          {operateOnly
            ? 'Timers are made in Pro Mode; Countdown to the start makes its own.'
            : 'A countdown can go up on the screens on its own, or in a message, for example “Sabha starts in 5:00”.'}
        </EmptyState>
      )}
    </Panel>
  );
}
