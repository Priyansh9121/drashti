import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { UnreadEnvelope } from './UnreadEnvelope';

it('the chat’s mark is an envelope with its number, said in words, and stands open once read', () => {
  const html = renderToStaticMarkup(<UnreadEnvelope count={3} read={false} words="3 new messages" />);
  expect(html).toContain('data-envelope');
  expect(html).toMatch(/>3</u);
  expect(html).toContain(', 3 new messages');
  expect(html).not.toContain('data-read');
  const read = renderToStaticMarkup(<UnreadEnvelope count={0} read words={undefined} />);
  expect(read).toContain('data-read');
  expect(read).not.toContain('sr-only');
});
