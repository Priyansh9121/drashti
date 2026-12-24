import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Found } from './Found';

const count = (page: string, of: string) => page.split(of).length - 1;
const parts = (n: number) =>
  Array.from({ length: n }, (_, part) => ({
    where: `Placeholder chapter · part ${String(part)}`,
    hits: Array.from({ length: 10 }, (_, id) => ({
      id,
      section: '',
      text: 'Placeholder words',
      heading: false,
    })),
    onChoose: vi.fn(),
  }));

it('draws the first of what a search found, and the rest once that comes near', () => {
  // The manual's first letter found a thousand passages: 6,665 parts of a page drawn at once, 0.1 to 0.3 s (alpha.31).
  const page = renderToStaticMarkup(<Found parts={parts(300)} testId="placeholder-hit" />);
  expect(count(page, 'data-testid="placeholder-hit"')).toBe(160);
  expect(page).toContain('aria-label="Placeholder chapter · part 0"');
  expect(count(page, 'data-picture-wanted')).toBe(1);
  // All there is, where it is little.
  const few = renderToStaticMarkup(<Found parts={parts(3)} testId="placeholder-hit" />);
  expect(count(few, 'data-testid="placeholder-hit"')).toBe(24);
  expect(few).not.toContain('data-picture-wanted');
});
