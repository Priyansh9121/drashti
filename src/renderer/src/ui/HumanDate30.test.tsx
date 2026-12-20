import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { HumanDate30 } from './HumanDate30';
it('keeps a full local date in tooltip and accessible name while showing only Today', () => {
  const date = new Date(2026, 11, 21, 12, 5);
  const html = renderToStaticMarkup(<HumanDate30 value={date} now={date} />);
  expect(html).toContain('>Today</time>');
  expect(html).toContain('title="Monday, 21 December 2026"');
  expect(html).toContain('aria-label="Monday, 21 December 2026"');
  expect(renderToStaticMarkup(<HumanDate30 value={date} now={date} showTime />)).toContain(
    '>Today 12:05</time>',
  );
  expect(renderToStaticMarkup(<HumanDate30 value="bad" now={date} />)).toBe('');
});
