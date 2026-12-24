import { REPORT_PRIVATE_ATTR } from '../../../shared/report-private';
import { countsDown, formatTimer, isRunning, timerValue, type TimerState } from '../../../shared/timers';
import { useEngine } from '../engine/engine-store';
import { engineNow } from '../render/clock';
import { useNow } from '../render/useNow';
import { TOOL_BY_ID } from './live-tools';
import type { ToolId } from './tool-dock-state';
import type { ToolDockStatus } from './tool-dock-status';

/** What is said of a tool in which nothing goes on. */
export const TOOL_AT_REST: Record<ToolId, string> = {
  audio: 'nothing playing',
  stage: 'no message shown',
  messages: 'none on the screens',
  chat: 'nothing new',
  timers: 'none running',
  'lower-thirds': 'none on the screens',
  'video-inputs': 'none on the screens',
  'qr-code': 'makes a slide with a code to scan',
  midi: 'no controller chosen',
  osc: 'off',
};

/** The timer to name of those that run: the countdown with the least left, or what counts up. No clock. */
export function runningTimer(timers: readonly TimerState[], now: number): TimerState | null {
  const left = (timer: TimerState) => (countsDown(timer) ? timerValue(timer, now) : Infinity);
  return timers
    .filter((timer) => timer.kind !== 'clock' && isRunning(timer))
    .reduce<TimerState | null>((least, timer) => (least && left(least) <= left(timer) ? least : timer), null);
}
/** Its time, and which way it goes: "4:12 left", "0:12 over", "1:05 so far". */
export function timerWords(timer: TimerState, now: number): string {
  const time = formatTimer(timer, now);
  if (!countsDown(timer)) return `${time} so far`;
  return time.startsWith('-') ? `${time.slice(1)} over` : `${time} left`;
}
function TimeWords({ timer }: { timer: TimerState }) {
  const now = useNow(100, (at) => timerWords(timer, at));
  return <span className="tabular-nums">{timerWords(timer, now)}</span>;
}

/** What goes on in a tool now, in a few words beside its name: its status as its button has it, or that nothing does. */
export function ToolWords({ id, status }: { id: ToolId; status: ToolDockStatus | undefined }) {
  const timers = useEngine((s) => (id === 'timers' ? s.state?.timers : undefined));
  const timer = timers ? runningTimer(timers, engineNow()) : null;
  if (timer) return <TimeWords timer={timer} />;
  if (!status) return TOOL_AT_REST[id];
  const words = status.label.slice(status.label.indexOf(': ') + 2);
  return status.private ? <span {...{ [REPORT_PRIVATE_ATTR]: '' }}>{words}</span> : words;
}

/** The tip of a tool in the rail: its name, and what goes on there. */
export function ToolTipWords({ id, status }: { id: ToolId; status: ToolDockStatus | undefined }) {
  return (
    <>
      <span className="font-medium">{TOOL_BY_ID[id].name}</span>
      <span className="text-muted">
        {' · '}
        <ToolWords id={id} status={status} />
      </span>
    </>
  );
}
