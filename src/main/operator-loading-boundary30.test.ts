import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import approved from '../shared/appearance/approved-colours30.json';
it('keeps the loader private to operator callers and moves sheen only by transform', () => {
  const root = join(__dirname, '../renderer/src');
  for (const file of ['render/MediaStill.tsx', 'render/SlideView.tsx', 'output/main.tsx', 'program/main.tsx'])
    expect(readFileSync(join(root, file), 'utf8')).not.toContain('operator-skeleton30');
  const css = readFileSync(join(root, 'operator/operator-skeleton30.css'), 'utf8');
  expect(css).toContain('transform: translateX');
  expect(css).not.toContain('background-position');
  expect(css).toContain("[data-console-motion30='on']");
  // A window holds over a hundred of them: none asks the page whether a key was pressed last.
  expect(css).not.toContain('data-by-key');
});

/*
 * alpha.31: the shapes of an open playlist lie on the ground, not on the panel, and were 7 % of the words in the
 * panel's white: 1.00 to 1 on White Royale's grey, so the place looked empty while it loaded.
 */
it('draws the shapes to be seen on the ground they lie on, in every approved colour', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/operator/operator-skeleton30.css'), 'utf8');
  const share = Number(
    /--bone31: color-mix\(in srgb, var\(--color-fg\) (\d+)%, var\(--skeleton-ground31, var\(--color-panel\)\)\);/u.exec(
      css,
    )?.[1],
  );
  const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const light = (rgb: number[]) => {
    const [r = 0, g = 0, b = 0] = rgb.map((v) =>
      v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  expect(approved.keep.length).toBe(55);
  for (const { id, t } of approved.keep)
    for (const ground of [t.bg, t.s1]) {
      const under = channels(ground);
      const bone = channels(t.tx).map((v, i) => (v * share + (under[i] ?? 0) * (100 - share)) / 100);
      const [low = 0, high = 0] = [light(bone), light(under)].sort((a, b) => a - b);
      expect((high + 0.05) / (low + 0.05), `${id} on ${ground}`).toBeGreaterThan(1.25);
    }
});
