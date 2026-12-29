import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SearchResult } from '../../../../shared/library/search';
import { setSearch, useSearch } from './library-store';

/* A verse pasted into the search box (alpha.33): main looks for its first 200 letters only. Placeholder words. */

const g = globalThis as { window?: unknown };
let before: unknown;
let answers: (() => void)[];

beforeEach(() => {
  vi.useFakeTimers();
  before = g.window;
  answers = [];
  g.window = {
    drashti: {
      library: {
        search: (query: string) =>
          new Promise<SearchResult>((answer) => {
            answers.push(() => {
              answer({ query: query.slice(0, 200), hits: [], more: false, legacyCount: 0 });
            });
          }),
      },
    },
  };
});
afterEach(() => {
  vi.useRealTimers();
  g.window = before;
  useSearch.setState({ query: '', result: null });
});

it('is answered, and only by what is in the box now', async () => {
  const verse = 'Placeholder line of a verse '.repeat(12);
  setSearch('older');
  await vi.advanceTimersByTimeAsync(60);
  setSearch(verse);
  await vi.advanceTimersByTimeAsync(60);
  answers[0]?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(useSearch.getState().result).toBeNull();
  answers[1]?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(useSearch.getState().result?.query).toBe(verse.slice(0, 200));
});
