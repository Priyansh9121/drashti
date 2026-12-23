import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CountWords31 } from './CountWords31';
import { rollFigures31 } from './RollNumber30';

it('pairs each figure with what stood in its place, counted from the right', () => {
  expect(rollFigures31(12, 13)).toEqual([
    { now: '1', was: '1' },
    { now: '3', was: '2' },
  ]);
  expect(rollFigures31(9, 10)).toEqual([
    { now: '1', was: '' },
    { now: '0', was: '9' },
  ]);
  expect(rollFigures31(1000, 999).map((f) => f.now)).toEqual(['', '', '9', '9', '9']);
  expect(rollFigures31(1000, 999).map((f) => f.was)).toEqual(['1', ',', '0', '0', '0']);
});
it('pops the counts in a sentence and leaves its words, years and names alone', () => {
  const html = renderToStaticMarkup(<CountWords31 words="3 of 1,204 in Sabha 2026 007" />);
  expect(html.match(/data-roll-number30/gu)).toHaveLength(2);
  expect(html.replace(/<[^>]+>/gu, '')).toBe('3 of 1,204 in Sabha 2026 007');
});
