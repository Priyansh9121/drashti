import { describe, expect, it } from 'vitest';
import * as accordion from './tool-accordion';
import { TOOL_BAR_ROWS, TOOL_GRID, TOOL_PANEL_ROW } from './tool-accordion';

/*
 * The tools two a row below 1360 px wide where scrollbars take room (rehearsal 2, CI's Mac part 1: a28-ui-tools :20
 * and :343 read one a row at 1280 × 720). CI's Mac VM draws classic scrollbars, as Windows does and as a Mac set to
 * always show them does, and two of them stand beside the tools' box at the live column's default (380 px): the live
 * column's kept gutter and the box's own while it scrolls (a short window, LIVE standing). Measured on this Mac at
 * 1280 × 720 (a28-fix-tools-row): the box is 356 px with overlay scrollbars, 334 with 11 px ones (CI's Mac VM) and 326
 * with 15 px ones, against two a row's 336 (21rem); 17 px ones (Windows' widest) leave it 322. Each button still keeps the 154 px every name needs beside its
 * status mark (ToolRail.tsx: the icon and padding 36, Picture in Picture's name 98, the mark 20): the grid's insets give
 * way first, and the drawer, across the grid's whole width, undoes the same insets.
 */
const BOX_CLASSIC_17 = 322;
const BUTTON = 154;
const GAP = 4; // gap-1

const px = (rem: string) => Number(rem) * 16;
const classes = (value: string) => value.split(/\s+/u).filter(Boolean);
/** The one-a-row threshold of a class list: its `@max-[…rem]/tools:` width (exclusive, Tailwind's `width < …`). */
const oneARowBelow = (value: string) => [
  ...new Set(
    [...value.matchAll(/@max-\[([\d.]+)rem\]\/tools:(?:grid-cols-1|\[grid-row)/gu)].map((m) =>
      px(m[1] ?? ''),
    ),
  ),
];
/** A spacing class's px (Tailwind's 4 px a step), its sign kept. */
const step = (cls: string) =>
  (cls.startsWith('-') ? -1 : 1) * Number(/-([\d.]+)$/u.exec(cls)?.[1] ?? 'NaN') * 4;
/** The grid's insets (px-*) at a box `width` below 1360 px: the base, or the one whose @min/@max range holds it. */
function inset(width: number, list: readonly string[], prop: 'px' | '-mx'): number {
  const ranged = list
    .map((c) =>
      new RegExp(`@min-\\[([\\d.]+)rem\\]/tools:@max-\\[([\\d.]+)rem\\]/tools:(${prop}-[\\d.]+)$`, 'u').exec(
        c,
      ),
    )
    .find((m) => m && width >= px(m[1] ?? '') && width < px(m[2] ?? ''));
  const base = list.find((c) => new RegExp(`^${prop}-[\\d.]+$`, 'u').test(c));
  return Math.abs(step(ranged?.[3] ?? base ?? 'NaN'));
}

describe('the tools keep two a row where scrollbars take room (rehearsal 2, a28-ui-tools :20 and :343)', () => {
  it('two a row down to a tools box of 322 px: 1280 × 720 with two classic 17 px scrollbars beside it', () => {
    const below = oneARowBelow(TOOL_GRID);
    expect(below).toHaveLength(1);
    expect(below[0]).toBeLessThanOrEqual(BOX_CLASSIC_17);
  });

  it('the toolbar’s rows and the open panel’s row change at that same width', () => {
    expect(oneARowBelow(TOOL_BAR_ROWS)).toEqual(oneARowBelow(TOOL_GRID));
    expect(oneARowBelow(TOOL_PANEL_ROW)).toEqual(oneARowBelow(TOOL_GRID));
  });

  it('every button keeps 154 px wherever there are two a row: the grid’s insets give way, never a name', () => {
    const list = classes(TOOL_GRID);
    const from = oneARowBelow(TOOL_GRID)[0] ?? Number.NaN;
    for (let width = from; width <= 480; width += 0.25) {
      const pad = inset(width, list, 'px');
      expect(
        (width - 2 * pad - GAP) / 2,
        `a ${String(width)} px box, ${String(pad)} px insets`,
      ).toBeGreaterThanOrEqual(BUTTON);
    }
  });

  it('the open panel spans the grid’s whole width at every width: it undoes the insets the grid has there', () => {
    const drawer = (accordion as Record<string, unknown>)['TOOL_DRAWER_INSET'];
    expect(typeof drawer).toBe('string');
    const grid = classes(TOOL_GRID);
    const undo = classes(String(drawer));
    for (let width = 240; width <= 480; width += 0.25)
      expect(inset(width, undo, '-mx'), `a ${String(width)} px box`).toBe(inset(width, grid, 'px'));
  });
});
