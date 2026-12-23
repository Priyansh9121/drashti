import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FAN_WAIT31, fanAsk31, wordsBeside31 } from './CardFan31';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** The Continue card as the page lays it out: where its picture and its first line stand. */
const card = (line: number) => {
  const places: Record<string, { offsetTop: number; offsetHeight: number }> = {
    '.today-thumb': { offsetTop: 16, offsetHeight: 72 },
    '.today-kicker': { offsetTop: line, offsetHeight: 16 },
    // display: contents in the compact Console: no box, so nought wherever its lines are.
    '[data-today-words]': { offsetTop: 0, offsetHeight: 0 },
  };
  return { querySelector: (selector: string) => places[selector] ?? null };
};

it('moves the words aside for the fan where they stand beside the picture, and not where they stand under it', () => {
  expect(wordsBeside31(card(18))).toBe(true);
  expect(wordsBeside31(card(16 + 72 + 2))).toBe(false);
  // A tile has no such lines: its words are always beside.
  expect(wordsBeside31({ querySelector: () => null })).toBe(true);
});

it('reads nothing for a mouse that only crosses the card, once for one that rests there, and shows nothing once it left', async () => {
  const read = vi.fn(() => Promise.resolve(['one', 'two']));
  const show = vi.fn();
  const ask = fanAsk31(read, show);
  ask.enter();
  await vi.advanceTimersByTimeAsync(FAN_WAIT31 - 1);
  ask.leave();
  await vi.advanceTimersByTimeAsync(1000);
  expect(read).not.toHaveBeenCalled();
  ask.enter();
  await vi.advanceTimersByTimeAsync(FAN_WAIT31);
  expect(read).toHaveBeenCalledTimes(1);
  expect(show).toHaveBeenCalledTimes(1);
  expect(show).toHaveBeenLastCalledWith(['one', 'two']);
  // Back again: it has them, so they come at once and are not read twice.
  ask.leave();
  ask.enter();
  await vi.advanceTimersByTimeAsync(0);
  expect(read).toHaveBeenCalledTimes(1);
  expect(show).toHaveBeenCalledTimes(2);
  // Left while they were on their way.
  ask.enter();
  ask.leave();
  await vi.advanceTimersByTimeAsync(1000);
  expect(show).toHaveBeenCalledTimes(2);
});
