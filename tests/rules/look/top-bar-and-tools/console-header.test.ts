import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../../../../src/shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../../src/shared/words/contrast';

it('keeps header state panels on their approved header ground in both modes', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*--color-panel:\s*var\(--color-header\)/u);
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*--color-fg:\s*var\(--color-on-header\)/u);
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*--d-heading:\s*var\(--color-on-header\)/u);
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*\n\s*color:\s*var\(--color-on-header\)/u);
  for (const entry of APPROVED_COLOURS_30) {
    expect(contrastRatio(entry.t.hdt, entry.t.hd), entry.id).toBeGreaterThanOrEqual(7);
  }
});

it('keeps room beside the live words and short mode labels at narrow widths', () => {
  const look = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  const header = readFileSync(
    join(__dirname, '../../../../src/renderer/src/styles/console-header.css'),
    'utf8',
  );
  expect(look).toMatch(/\[data-testid='live-status'\]:has\([^}]*padding-inline-end:\s*6px/u);
  expect(look).toMatch(
    /\[data-testid='live-text'\]\s*\{[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap/u,
  );
  // The native arranged-header fallback uses width:32px!important below 1440px.
  expect(header).toMatch(
    /\[data-console-mode-action\]\s*\{[^}]*width:\s*auto\s*!important;[^}]*min-width:\s*44px;[^}]*padding-inline:\s*10px\s*!important/u,
  );
});

it('colours every word of the LIVE line by its own mark, never by :has() before a *', () => {
  // One such rule in the page, and whatever comes into a row or a column has all of it styled again: a change of
  // mode styled the whole window twice (alpha.31).
  const look = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/look.css'), 'utf8');
  expect(look).toMatch(/\[data-testid='live-status'\]\[data-on-air\]\s*\{\s*& :is\(\*/u);
  expect(look).not.toMatch(/:has\([^{}]*\{[^{}]*&\s+(?::is\(\s*)?\*/u);
});
