import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newStageBox } from '../../../../shared/stage/stage-layouts';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { StageTimerControls } from './StageTimerControls';

/*
 * The time a stage timer counts down to, typed in place: a field of the time holds a whole one after each figure, so
 * "19:45" over "18:30" was 01:30, then 19:30, and every stage screen counted to those on the way (alpha.31). Drawn
 * without a DOM. Placeholder names only.
 */
const drawn = vi.hoisted(() => ({ at: 0, slots: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (first: unknown) => {
    const at = drawn.at++;
    if (drawn.slots.length <= at) drawn.slots.push(first);
    return [
      drawn.slots[at],
      (value: unknown) => {
        drawn.slots[at] = value;
      },
    ];
  },
  useContext: () => ({}),
  useId: () => 'field',
}));
const engine = vi.hoisted((): { state: Record<string, unknown> } => ({ state: {} }));
vi.mock('../../engine/engine-store', () => ({
  useEngine: (pick: (of: typeof engine) => unknown) => pick(engine),
}));
vi.mock('../../simple/simple-features-store', () => ({ useOperateOnly: () => false }));

const update = vi.fn((_id: string, _fields: object) => Promise.resolve({ ok: true }));
const countsTo = (targetTime: string): void => {
  const timer = {
    id: 't',
    name: 'Placeholder timer',
    kind: 'countdown_to_time',
    durationMs: 0,
    targetTime,
    allowsOverrun: false,
    startedAt: 1,
    elapsedMs: 0,
  } as unknown as TimerState;
  engine.state = {
    stage: { layout: { boxes: [{ ...newStageBox('timer', 't'), timerId: 't' }] } },
    timers: [timer],
  };
};

type View = ReactElement<Record<string, unknown>>;
/** Every element of the page, those a part of Drashti's own draws too. */
const elements = (node: ReactNode): View[] => {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  const { type, props } = node;
  const part = typeof type === 'function' && ['StageTimerRow', 'TargetField'].includes(type.name);
  return [
    node,
    ...elements(part ? (type as (props: object) => ReactNode)(props) : (props['children'] as ReactNode)),
  ];
};
const field = () => {
  drawn.at = 0;
  const found = elements(StageTimerControls()).find((e) => e.props['data-testid'] === 'stage-timer-target');
  if (!found) throw new Error('No field');
  return found.props as {
    value: string;
    onChange: (e: object) => void;
    onBlur: () => void;
    onKeyDown: (e: object) => void;
  };
};
const type = (...values: string[]) => {
  for (const value of values) field().onChange({ target: { value } });
};
const press = (key: string) =>
  field().onKeyDown({ key, preventDefault: () => undefined, stopPropagation: () => undefined });
/** The times every stage screen was told to count to. */
const kept = () => update.mock.calls.map(([, fields]) => (fields as { targetTime: string }).targetTime);
const settled = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

beforeEach(() => {
  drawn.slots = [];
  update.mockClear();
  vi.stubGlobal('window', { drashti: { timers: { update } } });
  countsTo('18:30');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ['Enter', () => press('Enter')],
  ['leaving the field', () => field().onBlur()],
])('is kept on %s, whole, never a time on the way to it', async (_how, done) => {
  type('01:30', '19:30', '19:04', '19:45');
  await settled();
  expect(kept()).toEqual([]);
  expect(field().value).toBe('19:45');
  done();
  await settled();
  expect(kept()).toEqual(['19:45']);
});

it('Esc puts back what it was, with nothing told to the stage', async () => {
  type('01:30');
  press('Escape');
  await settled();
  expect(field().value).toBe('18:30');
  field().onBlur();
  await settled();
  expect(kept()).toEqual([]);
});
