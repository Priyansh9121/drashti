import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { newStageBox } from '../../../shared/stage/stage-layouts';
import type { TimerState } from '../../../shared/messages-and-timers/timers';
import { StageTimerControls } from './timers/StageTimerControls';

const timer = (id: string, more: Partial<TimerState>) =>
  ({
    id,
    name: `Placeholder ${id}`,
    kind: 'countdown',
    durationMs: 300_000,
    targetTime: null,
    allowsOverrun: false,
    startedAt: null,
    elapsedMs: 0,
    ...more,
  }) as TimerState;
const engine = vi.hoisted((): { state: Record<string, unknown> } => ({ state: {} }));
vi.mock('../engine/engine-store', () => ({
  useEngine: (pick: (of: typeof engine) => unknown) => pick(engine),
  useNow: () => 0,
}));

it('draws the keys of each timer the stage layout shows: Start or Pause, and Reset where it counts', () => {
  engine.state = {
    stage: {
      layout: {
        boxes: ['stopped', 'running', 'clock'].map((id) => ({ ...newStageBox('timer', id), timerId: id })),
      },
    },
    timers: [
      timer('stopped', {}),
      timer('running', { startedAt: 1 }),
      timer('clock', { kind: 'countdown_to_time', targetTime: '19:30', durationMs: 0, startedAt: 1 }),
    ],
  };
  const keys = renderToStaticMarkup(<StageTimerControls />)
    .split('data-testid="stage-timer-row"')
    .slice(1)
    .map((row) => ['Start', 'Pause', 'Stop', 'Reset'].filter((key) => row.includes(`>${key}<`)));
  expect(keys).toEqual([['Start', 'Reset'], ['Pause', 'Reset'], ['Stop']]);
});
