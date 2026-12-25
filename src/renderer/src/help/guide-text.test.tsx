import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { parseMarkdown } from '../../../shared/words/markdown';
import { GuideText } from './GuideText';

it('names another guide by its tab, never by a file nobody can open', () => {
  const html = renderToStaticMarkup(
    <GuideText
      of="operator"
      blocks={parseMarkdown('Set up is in the admin’s guide (`docs/admin-guide.md`). Type `Ctrl`.')}
      current={null}
      sizes={{}}
    />,
  );
  expect(html).toMatch(/guide \(<strong[^>]*>Admin<\/strong>\)/);
  expect(html).not.toContain('docs/');
  expect(html).toMatch(/<code[^>]*>Ctrl<\/code>/);
});
