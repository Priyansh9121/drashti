import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Ek's dividers rest in the window's ground (alpha.28 UI P2, ART-DIRECTION.md §3; a28-ui-frame.spec.ts's Ek test).
 * Ek says its --d-ground again in every zone, from that zone's ink (styles/layouts.css), and alpha.29's arrangement grid
 * draws each column's divider in a zone of its own (ArrangementGrid.tsx), so a divider that took --d-ground took its
 * zone's ground, not the window's, and drew a line (the a11y run's shard 3: L 0.903 on White's 0.985, 0.386 on Black's
 * 0.321). The window's ground is said once, where it is drawn, and the dividers inherit that one.
 */

const source = (...parts: string[]) =>
  readFileSync(join(__dirname, '..', 'renderer', 'src', ...parts), 'utf8');
const flat = (text: string) => text.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');

describe("Ek's dividers in the window's ground", () => {
  const left = flat(source('operator', 'layout-left.css'));

  it('says the ground once where the window draws it, and the resting divider takes that one', () => {
    expect(left).toContain(
      ":root[data-layout='ek'] [data-window-width] { --ek-window-ground: var(--d-ground, var(--color-ink)); background-color: var(--ek-window-ground); }",
    );
    expect(left).toContain(
      ":root[data-layout='ek'][data-window-look] .splitter-column-target:not(:hover, :focus-visible, :active) > span { background-color: var(--ek-window-ground, var(--d-ground, var(--color-ink))); }",
    );
  });

  it('is needed: Ek says --d-ground again in each zone, and the grid draws its dividers in one, inside its window', () => {
    expect(flat(source('styles', 'layouts.css'))).toContain(
      ":root[data-layout='ek'], :root[data-layout='ek'] :is(body, [data-zone]), [data-layout-preview='ek'] { --d-side: var(--color-panel); --d-ground: color-mix(in oklab, var(--color-ink) 50%, var(--color-next-wash) 50%);",
    );
    const grid = source('operator', 'ArrangementGrid.tsx');
    const root = grid.indexOf('data-window-width={width}');
    const divider = grid.indexOf('data-arrangement-divider={divider.column}');
    expect(root).toBeGreaterThan(-1);
    expect(divider).toBeGreaterThan(root);
    expect(grid.slice(divider, grid.indexOf('>', divider))).toContain('data-zone={divider.zone}');
  });
});
