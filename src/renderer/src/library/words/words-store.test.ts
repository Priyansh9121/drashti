import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { NewFromWordsResult } from '../../../../shared/library/library';
import { closeWords, makeSlides, newFromWords, useWords } from './words-store';

/*
 * Make slides answered late (alpha.33: it waits while files come in). The window closed at the answer whatever was in
 * it by then: another one's words, typed since, went with it. Placeholder words only.
 */

let answer: (result: NewFromWordsResult) => void;
beforeEach(() => {
  vi.stubGlobal('window', {
    drashti: {
      library: {
        newFromWords: () => new Promise((done) => (answer = done)),
        list: () => Promise.resolve([]),
      },
    },
  });
  newFromWords();
  useWords.setState({ name: 'Placeholder first', text: 'Placeholder words' });
});
afterEach(() => {
  closeWords();
  vi.unstubAllGlobals();
});

it.each<NewFromWordsResult>([
  { ok: true, id: 'made' },
  { ok: false, message: 'Placeholder: the drive is full.' },
])('leaves the words of a window opened since alone ($ok)', async (result) => {
  const making = makeSlides().catch(() => undefined);
  // Thrown away meanwhile, and another one begun.
  closeWords();
  newFromWords();
  useWords.setState({ name: 'Placeholder second', text: 'Placeholder being typed' });
  answer(result);
  await making;
  expect(useWords.getState()).toEqual({
    open: true,
    name: 'Placeholder second',
    text: 'Placeholder being typed',
    saving: false,
    problem: null,
  });
});

it('keeps the words of a refused one, and says why', async () => {
  const making = makeSlides();
  expect(useWords.getState().saving).toBe(true);
  answer({ ok: false, message: 'Placeholder: the drive is full.' });
  await making;
  expect(useWords.getState()).toMatchObject({
    text: 'Placeholder words',
    saving: false,
    problem: 'Placeholder: the drive is full.',
  });
});
