import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/*
 * A key whose words change (Copy, then Copied) glides to them, its icon and its width with them (ui/buttons/Button.tsx, the words'
 * own part). It can do so only where the words are its one child and the icon is given to it: an icon laid in beside them
 * left the secret's Copy in Events out to jump.
 */
it('no key lays its own icon beside words that change', () => {
  const root = join(import.meta.dirname, '../../../../src/renderer/src');
  const beside = /\/>\s*\{[^{}?]+\? '[^']+' : '[^']+'\}\s*<\/Button>/u;
  const files = globSync('**/*.tsx', { cwd: root }).filter((file) => !file.endsWith('.test.tsx'));
  expect(files.length).toBeGreaterThan(200);
  expect(files.filter((file) => beside.test(readFileSync(join(root, file), 'utf8')))).toEqual([]);
});
