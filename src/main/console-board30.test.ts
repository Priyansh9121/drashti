import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('uses the authored Console region surfaces, soft controls and red live words', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/styles/console-look30.css'), 'utf8');
  expect(css).toContain('--color-ink: var(--console-s1)');
  expect(css).toContain('--color-ink: var(--console-bg)');
  expect(css).toContain('background-color: var(--console-s2)');
  expect(css).toContain('border-radius: 11px');
  expect(css).toContain('inset 3px 0 0 var(--console-ac)');
  expect(css).toMatch(/#live-preview-title[^}]*color:\s*var\(--console-live\)/u);
});
