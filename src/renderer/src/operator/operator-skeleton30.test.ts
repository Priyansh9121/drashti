import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSkeletonDelay30, operatorImagesPending30 } from './operator-skeleton30';
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
it('shows slow work after150ms and hands the same box off in220ms', () => {
  const changed = vi.fn();
  const clock = createSkeletonDelay30(changed, true);
  clock.pending(true);
  vi.advanceTimersByTime(149);
  expect(changed).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(changed).toHaveBeenLastCalledWith('shown');
  clock.pending(false);
  expect(changed).toHaveBeenLastCalledWith('leaving');
  vi.advanceTimersByTime(219);
  expect(changed).toHaveBeenLastCalledWith('leaving');
  vi.advanceTimersByTime(1);
  expect(changed).toHaveBeenLastCalledWith('hidden');
  clock.dispose();
});
it.each([false, true])('cache/fast work never flashes a skeleton (motion=%s)', (motion) => {
  const changed = vi.fn();
  const clock = createSkeletonDelay30(changed, motion);
  clock.pending(true);
  vi.advanceTimersByTime(100);
  clock.pending(false);
  vi.advanceTimersByTime(1000);
  expect(changed.mock.calls.flat()).not.toContain('shown');
  clock.dispose();
});
it('reduced or Off motion removes a loaded skeleton immediately, without a handoff animation', () => {
  const changed = vi.fn();
  const clock = createSkeletonDelay30(changed, false);
  clock.pending(true);
  vi.advanceTimersByTime(150);
  clock.pending(false);
  expect(changed).toHaveBeenLastCalledWith('hidden');
  expect(changed.mock.calls.flat()).not.toContain('leaving');
  clock.dispose();
});
it('disposes timers when a virtual row recycles and treats errors/cache as settled native images', () => {
  const changed = vi.fn();
  const clock = createSkeletonDelay30(changed, true);
  clock.pending(true);
  clock.dispose();
  vi.advanceTimersByTime(1000);
  expect(changed).not.toHaveBeenCalled();
  expect(operatorImagesPending30([{ src: 'slow', complete: false }])).toBe(true);
  expect(
    operatorImagesPending30([
      { src: 'cached', complete: true },
      { src: 'broken', complete: true },
    ]),
  ).toBe(false);
  expect(operatorImagesPending30([])).toBe(false);
});
it('keeps the loader private to operator callers and moves sheen only by transform', () => {
  const root = join(__dirname, '..');
  for (const file of ['render/MediaStill.tsx', 'render/SlideView.tsx', 'output/main.tsx', 'program/main.tsx'])
    expect(readFileSync(join(root, file), 'utf8')).not.toContain('operator-skeleton30');
  const css = readFileSync(join(__dirname, 'operator-skeleton30.css'), 'utf8');
  expect(css).toContain('transform: translateX');
  expect(css).not.toContain('background-position');
  expect(css).toContain("[data-console-motion30='on']");
});

it('cancel during delay and renewed pending during handoff cannot leave an old timer hiding current work', () => {
  const changed = vi.fn();
  const clock = createSkeletonDelay30(changed, true);
  clock.pending(true);
  vi.advanceTimersByTime(149);
  clock.pending(false);
  vi.advanceTimersByTime(1);
  expect(changed).not.toHaveBeenCalled();
  clock.pending(true);
  vi.advanceTimersByTime(150);
  clock.pending(false);
  vi.advanceTimersByTime(100);
  clock.pending(true);
  expect(changed).toHaveBeenLastCalledWith('shown');
  vi.advanceTimersByTime(220);
  expect(changed).toHaveBeenLastCalledWith('shown');
  clock.pending(false);
  vi.advanceTimersByTime(220);
  expect(changed).toHaveBeenLastCalledWith('hidden');
  clock.dispose();
});
