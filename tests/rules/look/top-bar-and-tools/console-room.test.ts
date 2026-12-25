import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { arrangementGrid } from '../../../../src/renderer/src/operator/layout/arrangement-grid';
const css = (file: string) => readFileSync(join(__dirname, '../../../../src/renderer/src', file), 'utf8');
it('uses the owner room tracks only for Console and retains the archived Night geometry', () => {
  expect(arrangementGrid('console', 1024).columns).toEqual([232, '1fr', 304, 72]);
  expect(arrangementGrid('console', 1280).columns).toEqual([280, '1fr', 372, 84]);
  expect(arrangementGrid('console', 1024).rows).toEqual([56, '1fr', 48, 54]);
  expect(arrangementGrid('night', 1024).columns).toEqual([224, '1fr', 300, 58]);
  expect(arrangementGrid('night', 1024).rows).toEqual([54, '1fr', 36, 42]);
});
it('defines the exact room axes and compact boundary without a second override sheet', () => {
  const owner = css('styles/console-look.css');
  expect(owner).toContain(":root[data-arrangement='console'] {");
  for (const token of [
    '--room-panel: 16px',
    '--room-gap: 10px',
    '--room-tool: 8px',
    '--room-bar: 54px',
    '--room-show-control: 38px',
  ])
    expect(owner).toContain(token);
  expect(owner).toContain('@media (width < 1200px), (height < 780px)');
  for (const token of ['--room-panel: 12px', '--room-gap: 8px', '--room-tool: 4px'])
    expect(owner).toContain(token);
  expect(css('operator/layout/columns/arrangement-live.css')).toContain(
    'height: var(--room-show-control, 32px)',
  );
  expect(css('operator/layout/arrangement-bottom.css')).toContain('height: var(--room-bar, 42px)');
  expect(css('operator/layout/columns/arrangement-left.css')).toContain(
    'height: var(--room-list-strip-height, 28px)',
  );
  expect(css('wallpapers/wallpaper-row.css')).toContain('height: var(--room-wall, 36px)');
  expect(css('operator/layout/arrangement-grid.css')).toContain(
    ".arrangement-slot[data-arrangement-slot='wallpaper'] {",
  );
  expect(css('operator/layout/arrangement-grid.css')).toContain('padding: var(--room-wall-slot-pad, 0px)');
});
it('fits ten complete native tools in the smallest approved room while preserving actual twenty-pixel SVG marks', () => {
  const rail = css('operator/tools/tool-rail-placement.css');
  expect(rail).toContain('--room-tool-icon-box: 20px');
  expect(rail).toContain('gap: var(--room-tool, 0px)');
  expect(rail).toContain('padding: var(--room-rail-padding, 0px)');
  expect(rail).toContain('--room-caption-wrap: normal');
  const identity = css('ui/drawing/Identity.tsx');
  expect(identity).toContain('height: `var(--room-tool-icon-box, ${size}px)`');
  expect(identity).toContain('<Shape size={(size * 2) / 3}');
  const owner = css('styles/console-look.css');
  expect(owner).toContain('--room-tool-min: 55px');
  expect(owner).toContain('--room-tool-min: 46px');
  expect(10 * 46 + 9 * 4 + 2 * 4).toBeLessThanOrEqual(700 - 56 - 54);
  expect(10 * 55 + 9 * 8 + 2 * 8).toBeLessThanOrEqual(780 - 56 - 54);
  // And at Drashti's least on Windows, 601 px inside, 2 px apart (alpha.31).
  expect(rail).toMatch(/@media \(height < 614px\) \{[^{}]+\{\s*--room-tool: 2px;/u);
  expect(10 * 46 + 9 * 4 + 2 * 4).toBeLessThanOrEqual(614 - 56 - 54);
  expect(10 * 46 + 9 * 2 + 2 * 4).toBeLessThanOrEqual(601 - 56 - 54);
  // In a shorter one the rows give, never under an icon and its name: a column that scrolled cut the names by its bar.
  expect(rail).toMatch(
    /@media \(height < 600px\) \{[^{}]+\{\s*--room-tool-min: clamp\(34px, round\(down, \(100vh - 140px\) \/ 10, 1px\), 46px\);\s*--room-tool-padding: 1px;/u,
  );
  expect(20 + 12 + 2 * 1).toBeLessThanOrEqual(34);
  for (let height = 480; height < 600; height++) {
    const row = Math.min(46, Math.max(34, Math.floor((height - 140) / 10)));
    expect(10 * row + 9 * 2 + 2 * 4, String(height)).toBeLessThanOrEqual(height - 56 - 54);
  }
});
it('aligns the native LIVE picture, above-picture frame and transport at the panel inset', () => {
  expect(css('styles/console-look.css')).toContain('--room-live-outset: 0px');
  expect(css('styles/look-depth.css')).toContain(
    'margin-inline: calc(-1 * var(--room-live-outset, var(--depth-gap)))',
  );
  expect(css('operator/live/live-corners.css')).toContain(
    'margin-inline: calc(-1 * var(--room-live-outset, var(--depth-gap)))',
  );
  expect(css('operator/layout/columns/arrangement-live.css')).toContain('var(--room-panel, 12px)');
});

it('retains native transport padding and gap as the explicit Console room fallbacks', () => {
  const transport = css('operator/layout/columns/arrangement-live.css');
  expect(transport).toContain('gap: var(--room-gap, 8px);');
  expect(transport).toContain(
    'padding: calc(var(--room-gap, 0.5rem) - var(--live-give-next, 0px)) var(--room-panel, 12px) 0;',
  );
});
