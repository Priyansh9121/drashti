import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { REST_MS } from '../../../shared/point-ahead';
import { aboutToShow } from './about-to-show';

const said = vi.fn(() => Promise.resolve(null));

beforeEach(() => {
  vi.useFakeTimers();
  said.mockClear();
  vi.stubGlobal('drashti', { engine: { pointAt: said } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('says a row once the pointer rests on it, and not one it only passes', () => {
  const [first, second] = [
    aboutToShow({ lowerThirdId: 'placeholder-1' }),
    aboutToShow({ timerId: 'placeholder-2' }),
  ];
  first.onPointerEnter();
  vi.advanceTimersByTime(REST_MS / 2);
  first.onPointerLeave();
  second.onPointerEnter();
  expect(said).not.toHaveBeenCalled();
  vi.advanceTimersByTime(REST_MS);
  second.onPointerLeave();
  vi.advanceTimersByTime(10_000);
  expect(said.mock.calls).toEqual([[{ timerId: 'placeholder-2' }]]);
});

it('says it at once at a press, and as the keyboard comes to it', () => {
  const row = aboutToShow({ lowerThirdId: 'placeholder-1' });
  row.onPointerDown();
  row.onFocus();
  expect(said).toHaveBeenCalledTimes(2);
});
