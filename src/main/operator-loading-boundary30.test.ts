import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
it('keeps the loader private to operator callers and moves sheen only by transform', () => {
  const root = join(__dirname, '../renderer/src');
  for (const file of ['render/MediaStill.tsx', 'render/SlideView.tsx', 'output/main.tsx', 'program/main.tsx'])
    expect(readFileSync(join(root, file), 'utf8')).not.toContain('operator-skeleton30');
  const css = readFileSync(join(root, 'operator/operator-skeleton30.css'), 'utf8');
  expect(css).toContain('transform: translateX');
  expect(css).not.toContain('background-position');
  expect(css).toContain("[data-console-motion30='on']");
});
