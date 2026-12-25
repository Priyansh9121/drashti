import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import approved from '../../../src/shared/appearance/colours/approved-colours30.json';
import { windowStyleRules } from '../../../src/main/testing/style-rules/window-style-rules';
import { COLOUR_COUNT } from '../../../src/shared/appearance/colours/colour-count.fixture';
it('keeps the loader private to operator callers and moves sheen only by transform', () => {
  const root = join(__dirname, '../../../src/renderer/src');
  for (const file of [
    'render/video/MediaStill.tsx',
    'render/slide/SlideView.tsx',
    'output/main.tsx',
    'program/main.tsx',
  ])
    expect(readFileSync(join(root, file), 'utf8')).not.toContain('operator-skeleton');
  const css = readFileSync(join(root, 'operator/start/operator-skeleton.css'), 'utf8');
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
  const css = readFileSync(
    join(__dirname, '../../../src/renderer/src/operator/start/operator-skeleton.css'),
    'utf8',
  );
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
  expect(approved.keep.length).toBe(COLOUR_COUNT);
  for (const { id, t } of approved.keep)
    for (const ground of [t.bg, t.s1]) {
      const under = channels(ground);
      const bone = channels(t.tx).map((v, i) => (v * share + (under[i] ?? 0) * (100 - share)) / 100);
      const [low = 0, high = 0] = [light(bone), light(under)].sort((a, b) => a - b);
      expect((high + 0.05) / (low + 0.05), `${id} on ${ground}`).toBeGreaterThan(1.25);
    }
});

/*
 * alpha.31: sixty choices of a picture, each with three clouds adrift while it was waited for, were 183 movements on 286
 * layers. One picture's place is a single still part, which only fades; the wiping and the clouds belong to the lists'.
 */
it('keeps one picture’s place still: nothing in it moves, waiting or leaving', () => {
  const view = readFileSync(
    join(__dirname, '../../../src/renderer/src/operator/start/OperatorSkeleton.tsx'),
    'utf8',
  );
  expect(view).toContain(`{phase !== 'hidden' && shape === 'picture' && <span data-skeleton-face31="" />}`);
  expect(view).toContain(`{phase !== 'hidden' && shape !== 'picture' && (`);
  const moving = windowStyleRules()
    .filter(
      ({ file, body }) =>
        file === 'operator/start/operator-skeleton.css' && body.includes('animation: skeleton'),
    )
    .flatMap(({ selectors }) => selectors);
  expect(moving.length).toBeGreaterThan(3);
  for (const selector of moving) expect(selector).toMatch(/\[data-skeleton-(?:cloud31|wipe31)\]/u);
});
