import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { chunk31 } from './chunk31';

it('a dialog whose code was read ahead is there in the drawing that opens it, and not asked for again', async () => {
  const ask = vi.fn(() => Promise.resolve({ Sheet: ({ words }: { words: string }) => <p>{words}</p> }));
  const chunk = chunk31(ask);
  const Sheet = chunk.part(
    (m) => m.Sheet,
    ({ words }) => <i>{words}, soon</i>,
  );
  expect(renderToStaticMarkup(<Sheet words="open" />)).toBe('<i>open, soon</i>');
  await chunk.load();
  expect(renderToStaticMarkup(<Sheet words="open" />)).toBe('<p>open</p>');
  expect(ask).toHaveBeenCalledTimes(1);
});
