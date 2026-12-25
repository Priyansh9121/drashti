import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('a line figure goes first in a short room: the words and the keys stay', () => {
  const css = readFileSync(
    join(import.meta.dirname, '../../../../src/renderer/src/ui/drawing/line-figure.css'),
    'utf8',
  );
  for (const room of ['@container (height < 296px)', '@media (height < 700px)'])
    expect(css.slice(css.indexOf(room))).toMatch(
      /^[^{]+\{\s*\[data-empty\] > \[data-line-figure\] \{\s*display: none;/u,
    );
});
