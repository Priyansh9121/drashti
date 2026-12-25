import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('keeps approved primary foil more specific than legacy zoned Depth paint', () => {
  const source = readFileSync(
    join(__dirname, '../../../../src/renderer/src/styles/console-look.css'),
    'utf8',
  );
  expect(source).toMatch(
    /html\[data-arrangement='console'\]\[data-window-look='depth'\][^{]+\[data-zone\][^{]+\[data-variant='primary'\][^{]+\{[^}]+background-image:\s*var\(--console-primary-image, none\)/u,
  );
  expect(source).toContain('background-size: 250% 100%');
});
