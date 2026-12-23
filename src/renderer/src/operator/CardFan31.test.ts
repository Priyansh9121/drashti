import { expect, it } from 'vitest';
import { wordsBeside31 } from './CardFan31';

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
