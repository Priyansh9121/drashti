import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * alpha.29 Pro: the playlists' column even at both ends, 8 px (the approved mock's list head, `.lhead` 6px 8px; the
 * lead's ruling of 16 Dec, option 2). The divider after the list no longer keeps 24 px empty at the column's end. The
 * list's scroller runs to that end, its scrollbar along the line, so the divider's target, still 24 px, lies just past
 * the line, the line its first pixel, over the next slot's start, which keeps that clear (renderer/src/operator/
 * arrangement-list-inset.test.tsx marks the slots; tests/e2e/a29-left-even.spec.ts presses beside it). Read here, as
 * middle-words-contrast.test.ts reads the renderer's CSS. Not where the tool rail meets the line (R, T): the list keeps
 * the gutter there (the lead's ruling of 16 Dec).
 */
const operator = join(__dirname, '..', 'renderer', 'src', 'operator');
const strip = (name: string) => readFileSync(join(operator, name), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
const grid = strip('arrangement-grid.css');
const left = strip('arrangement-left.css');

/** The declarations of the one rule with exactly this selector. */
function rule(css: string, selector: string): Record<string, string> {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter(
    (match) => (match[1] ?? '').replace(/\s+/gu, ' ').trim() === selector,
  );
  expect(found, selector).toHaveLength(1);
  return Object.fromEntries(
    (found[0]?.[2] ?? '')
      .split(';')
      .map((decl) => decl.trim())
      .filter(Boolean)
      .map((decl) => {
        const at = decl.indexOf(':');
        return [decl.slice(0, at).trim(), decl.slice(at + 1).trim()];
      }),
  );
}
const px = (value: string | undefined) => {
  if (value === '0') return 0;
  const n = /^(-?\d+(?:\.\d+)?)px$/u.exec(value ?? '')?.[1];
  if (n === undefined) throw new Error(`not px: ${String(value)}`);
  return Number(n);
};

const ARRANGED = ".arrangement-grid[data-arrangement-resizable='true']";
const TARGET = '.arrangement-divider[data-arrangement-past-line] .splitter-column-target';

describe('the playlists’ column, even at both ends in Pro', () => {
  const head = rule(left, '.arrangement-list-head');
  const inset = px(head['padding']?.split(/\s+/u)[1]);
  const target = rule(grid, TARGET);
  const reach = 0 - px(target['margin-inline-start']) || 0;
  const width = px(target['width']);

  it('the list head is 8 px in at both ends, the mock’s', () => {
    expect(head['padding']).toBe('4px 8px');
    expect(inset).toBe(8);
  });

  it('the divider after the list keeps a 24 px target that starts on its line and reaches back over none of the list', () => {
    expect(width).toBe(24);
    // Not over the list's 8 px: its scroller's scrollbar runs along the line (a25-ui1-depth-targets.spec.ts).
    expect(reach).toBe(0);
    expect(reach).toBeLessThan(inset);
    // Its line on the divider's own pixel, as before: 0.5 px past the reach, the 1 px line centred there.
    expect(rule(grid, `${TARGET} > span`)).toEqual({ left: `${String(reach + 0.5)}px` });
  });

  it('the slot after the divider keeps its start clear for the rest of the target', () => {
    // The target past the line: the next slot's own first control is 12 px in (SC-RUN1's probe of every arrangement
    // at 82cb90494d), and 12 px more makes 24, where the target ends.
    const start = px(rule(grid, `${ARRANGED} [data-arrangement-after-list]`)['padding-inline-start']);
    expect(12 + start).toBe(width - reach);
  });

  it('no gutter rule of the list’s or the rail’s own: the end one only, which the list keeps beside the rail alone', () => {
    expect(rule(grid, `${ARRANGED} [data-arrangement-gutter='end']`)).toEqual({
      'padding-inline-end': '24px',
    });
    expect(grid).not.toMatch(/\[data-arrangement-slot='left'\][^{]*\{[^}]*padding-inline/u);
    // Nor does the rail take any room of its own for it.
    expect(grid).not.toMatch(/\[data-arrangement-slot='rail'\][^{]*\{[^}]*padding-inline/u);
  });
});
