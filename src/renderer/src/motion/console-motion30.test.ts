import { expect, it } from 'vitest';
import {
  CONSOLE_MOTION30,
  CONSOLE_OUT30,
  CONSOLE_SPRING30,
  acceptSuccess30,
  consoleMotionAllowed30,
  workProgress30,
  consoleIconFrames30,
} from './console-motion30';

it('uses the owner sample times and distances without changing the existing panel spring', () => {
  expect(CONSOLE_MOTION30).toMatchObject({
    press: 90,
    hover: 160,
    move: 240,
    swap: 240,
    ring: 420,
    progress: 180,
    handoff: 220,
    skeletonDelay: 150,
    doneHold: 1100,
    sheen: 1300,
    pressScale: 0.97,
    iconScale: 0.25,
    ringX: 1.12,
    ringY: 1.4,
  });
  expect(CONSOLE_OUT30).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
  expect(CONSOLE_SPRING30).toBe(
    'linear(0, .142, .408, .658, .839, .95, 1.006, 1.026, 1.028, 1.021, 1.014, 1.007, 1.003, 1)',
  );
});

const allowed = {
  privateUi: true,
  output: false,
  console: true,
  opened: true,
  chip: true,
  off: false,
  reduced: false,
  forced: false,
  hidden: false,
};
it('never starts these effects on an audience/program page or in reduced, Off or forced colours', () => {
  expect(consoleMotionAllowed30(allowed)).toBe(true);
  for (const change of [
    { privateUi: false },
    { output: true },
    { console: false },
    { opened: false },
    { chip: false },
    { off: true },
    { reduced: true },
    { forced: true },
    { hidden: true },
  ])
    expect(consoleMotionAllowed30({ ...allowed, ...change }), JSON.stringify(change)).toBe(false);
});

it('consumes only a fresh actual success identity, never replaying it after idle or a rerender', () => {
  let last: string | number | undefined;
  for (const signal of [undefined, '', Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(acceptSuccess30(last, signal)).toEqual({ last: undefined, accepted: false });
  }
  let next = acceptSuccess30(last, 'save-1');
  expect(next.accepted).toBe(true);
  last = next.last;
  for (const signal of ['save-1', undefined, 'save-1']) {
    next = acceptSuccess30(last, signal);
    expect(next.accepted).toBe(false);
    last = next.last;
  }
  expect(acceptSuccess30(last, 'copy-2')).toEqual({ last: 'copy-2', accepted: true });
});

it('keeps unknown work indeterminate and never advances work by a timer', () => {
  expect(workProgress30('idle', 0.8)).toBe(0);
  expect(workProgress30('busy', undefined)).toBeUndefined();
  expect(workProgress30('busy', Number.NaN)).toBeUndefined();
  expect(workProgress30('busy', 0)).toBe(0);
  expect(workProgress30('busy', 0.43)).toBe(0.43);
  expect(workProgress30('busy', -1)).toBe(0);
  expect(workProgress30('busy', 2)).toBe(1);
  expect(workProgress30('done', undefined)).toBe(1);
});

it('softens only the icon with the approved scale, opacity and small blur, reversing the same pair', () => {
  const frames = consoleIconFrames30(true);
  expect(frames).toEqual([
    { opacity: 0, transform: 'scale(0.25)', filter: 'blur(4px)' },
    { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
  ]);
  expect(consoleIconFrames30(false)).toEqual([...frames].reverse());
});
