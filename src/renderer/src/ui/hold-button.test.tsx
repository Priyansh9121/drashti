import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { BUILT_IN } from '../../../shared/appearance/appearances';
import { APPROVED_APPEARANCES_30 } from '../../../shared/appearance/approved-appearance30';
import { contrastRatio } from '../../../shared/contrast';
import { ConfirmDialog } from './Dialog';
import { HoldButton } from './HoldButton';
import { Trash2 } from './icons';

vi.mock('react-dom', async (original) => ({
  ...(await original<object>()),
  createPortal: (what: ReactNode) => what,
}));
beforeAll(() => vi.stubGlobal('document', { body: null }));
afterAll(() => vi.unstubAllGlobals());

const nothing = () => undefined;

it('says that it is held for, and how else it is done', () => {
  const html = renderToStaticMarkup(<HoldButton to="delete" onHeld={nothing} />);
  expect(html).toMatch(/<button[^>]*aria-description="Keep it held for a second, or press it twice\."/u);
  expect(html.replace(/<[^>]+>/gu, '')).toBe('Hold to delete');
  expect(html).toContain('role="status"');
});

it('a question about what goes for good has a held key, and Cancel is as it was', () => {
  const ask = (forGood: boolean) =>
    renderToStaticMarkup(
      <ConfirmDialog
        title="Delete “Placeholder”?"
        confirmLabel="Delete"
        forGood={forGood}
        onCancel={nothing}
        onConfirm={nothing}
      >
        <p>Placeholder</p>
      </ConfirmDialog>,
    );
  expect(ask(true)).toContain('Hold to delete');
  expect(ask(true)).toMatch(/>Cancel</u);
  expect(ask(false)).not.toContain('Hold to');
});

it('the bin’s lid is its last two lines, which is what the style sheet lifts', () => {
  const lines = [...renderToStaticMarkup(<Trash2 />).matchAll(/<path d="([^"]+)"/gu)].map(([, d]) => d);
  expect(lines).toHaveLength(5);
  expect(lines.slice(3)).toEqual(['M3 6h18', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2']);
});

it('the filling is the key turned round, whose words are read on it in every colour (approved-look30.test.ts)', () => {
  const css = readFileSync(new URL('./hold-button.css', import.meta.url), 'utf8');
  expect(css).toContain('background: var(--k3-words, var(--color-danger));');
  expect(css).toContain('color: var(--k3-face-b, var(--color-panel));');
  // In a look with keys of its own, the colour's own pair for deleting.
  for (const { id, colours } of [...BUILT_IN, ...APPROVED_APPEARANCES_30])
    expect(contrastRatio(colours.panel, colours.danger), id).toBeGreaterThanOrEqual(4.5);
});
