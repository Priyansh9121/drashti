import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../shared/appearance/approved-look30';
import { contrastRatio } from '../shared/contrast';

it('keeps header state panels on their approved header ground in both modes', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/styles/console-look30.css'), 'utf8');
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*--color-panel:\s*var\(--color-header\)/u);
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*--color-fg:\s*var\(--color-on-header\)/u);
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*--d-heading:\s*var\(--color-on-header\)/u);
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*\n\s*color:\s*var\(--color-on-header\)/u);
  for (const entry of APPROVED_COLOURS_30) {
    expect(contrastRatio(entry.t.hdt, entry.t.hd), entry.id).toBeGreaterThanOrEqual(7);
  }
});
