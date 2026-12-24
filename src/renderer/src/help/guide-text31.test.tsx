import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { parseMarkdown } from '../../../shared/markdown';
import { GuideText } from './GuideText';

const long = parseMarkdown(
  ['# Placeholder', ...Array.from({ length: 400 }, (_, n) => `Passage ${String(n)}.`)].join('\n\n'),
);
const passages = (current: number | null) =>
  renderToStaticMarkup(<GuideText of="placeholder" blocks={long} current={current} sizes={{}} />).split(
    'data-passage=',
  ).length - 1;

it('a long guide opens with what is seen of it, not all its 400 passages at once', () => {
  expect(passages(null)).toBe(30);
});

it('opened at a passage far down, it has that one and those round it', () => {
  expect(passages(300)).toBeGreaterThan(306);
  expect(passages(300)).toBeLessThan(330);
});
