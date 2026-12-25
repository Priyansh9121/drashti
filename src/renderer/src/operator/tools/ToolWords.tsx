import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import {
  countsDown,
  formatTimer,
  isRunning,
  timerValue,
  type TimerState,
} from '../../../../shared/messages-and-timers/timers';
import { useEngine } from '../../engine/engine-store';
import { engineNow } from '../../render/timer/clock';
import { useNow } from '../../render/timer/useNow';
import type { ToolId } from './tool-dock-state';
import type { ToolDockStatus, ToolDockStatusTone } from './tool-dock-status';

/** What the whole panel says of a tool in which nothing goes on, beside its name. */
const AT_REST: Record<ToolId, string> = {
  audio: 'silent',
  stage: 'none up',
  messages: 'none up',
  chat: 'none new',
  timers: 'none on',
  'lower-thirds': 'none up',
  'video-inputs': 'none up',
  'qr-code': 'make one',
  midi: 'not set up',
  osc: 'off',
};
/** And in which something does, by what its mark says (tool-dock-status.ts); a number is put before it. */
const GOING: Record<ToolId, Partial<Record<ToolDockStatusTone, string>>> = {
  audio: { running: 'playing', paused: 'paused' },
  stage: { running: 'up' },
  messages: { running: 'up' },
  chat: { attention: 'new' },
  timers: { running: 'on screen', paused: 'paused' },
  'lower-thirds': { running: 'up' },
  'video-inputs': { running: 'on screen' },
  'qr-code': {},
  midi: { running: 'connected', pending: 'waiting' },
  osc: { running: 'listening', pending: 'starting' },
};
const COUNTED: ReadonlySet<ToolId> = new Set(['messages', 'chat', 'timers']);

/** What goes on in a tool, in two words or three. */
export function toolWords(id: ToolId, status: ToolDockStatus | undefined): string {
  if (!status) return AT_REST[id];
  const going = GOING[id][status.tone] ?? 'look here';
  const count = COUNTED.has(id) && going !== 'on screen' ? /\d+/u.exec(status.label)?.[0] : undefined;
  return count ? `${count} ${going}` : going;
}

/** The timer to name of those that run: the countdown with the least left, or what counts up. No clock. */
export function runningTimer(timers: readonly TimerState[], now: number): TimerState | null {
  const left = (timer: TimerState) => (countsDown(timer) ? timerValue(timer, now) : Infinity);
  return timers
    .filter((timer) => timer.kind !== 'clock' && isRunning(timer))
    .reduce<TimerState | null>((least, timer) => (least && left(least) <= left(timer) ? least : timer), null);
}
/** Its time, and which way it goes: "4:12 left", "0:12 over"; past an hour, or counting up, its time alone. */
export function timerWords(timer: TimerState, now: number): string {
  const time = formatTimer(timer, now);
  if (!countsDown(timer) || time.length > 6) return time;
  return time.startsWith('-') ? `${time.slice(1)} over` : `${time} left`;
}
function TimeWords({ timer }: { timer: TimerState }) {
  const now = useNow(100, (at) => timerWords(timer, at));
  return <span className="tabular-nums">{timerWords(timer, now)}</span>;
}

/**
 * What goes on in a tool now, beside its name or, under its icon in a small window, in place of it: a running timer's own
 * time first.
 */
export function ToolWords({ id, status }: { id: ToolId; status: ToolDockStatus | undefined }) {
  const timers = useEngine((s) => (id === 'timers' ? s.state?.timers : undefined));
  const timer = timers ? runningTimer(timers, engineNow()) : null;
  if (timer) return <TimeWords timer={timer} />;
  const words = toolWords(id, status);
  return status?.private ? <span {...{ [REPORT_PRIVATE_ATTR]: '' }}>{words}</span> : words;
}
