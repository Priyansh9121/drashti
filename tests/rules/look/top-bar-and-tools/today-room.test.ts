import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('Today never scrolls sideways: a leaning card brings no bar where bars take room', () => {
  const css = readFileSync(
    join(__dirname, '../../../../src/renderer/src/operator/today/layout-today.css'),
    'utf8',
  );
  expect(/\[data-today-place\] \{([^}]*)\}/u.exec(css)?.[1]).toContain('overflow-x: hidden;');
});
