import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BUILT_IN } from '../shared/appearance/appearances';
import { APPROVED_APPEARANCES_30 } from '../shared/appearance/approved-appearance30';
import { contrastRatio } from '../shared/contrast';

/** What a key that is held to delete promises (renderer/src/ui/hold-button.css). */
it('the filling is the key turned round, whose words are read on it in every colour (approved-look30.test.ts)', () => {
  const css = readFileSync(join(import.meta.dirname, '../renderer/src/ui/hold-button.css'), 'utf8');
  expect(css).toContain('background: var(--k3-words, var(--color-danger));');
  expect(css).toContain('color: var(--k3-face-b, var(--color-panel));');
  // In a look with keys of its own, the colour's own pair for deleting.
  for (const { id, colours } of [...BUILT_IN, ...APPROVED_APPEARANCES_30])
    expect(contrastRatio(colours.panel, colours.danger), id).toBeGreaterThanOrEqual(4.5);
});
