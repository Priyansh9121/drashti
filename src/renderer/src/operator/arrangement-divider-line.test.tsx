import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArrangementGrid, type ArrangementSlots } from './ArrangementGrid';
import { arrangementColumns } from './arrangement-columns';
import { arrangementChoices, arrangementGrid } from './arrangement-grid';

/*
 * alpha.29 Pro: no divider's target covers a control (the lead's rule of 16 Dec). A divider stands on its boundary's
 * pixel, the first of the column after it, but where that column starts a control on that pixel: there it stands one
 * back, on the last pixel of the column before, its 24 px target in the 24 px that column keeps empty
 * (arrangement-grid.css), so nothing past the line loses a pixel. Those are the tool rail after the list (R, T), the
 * playlists after a divider (D, O, Q; arrangement-list-inset.test.tsx), and, here, the LIVE column that starts with
 * the tools' grid (Daylight, C; Reading desk, J), whose chips took the LIVE divider's first pixel until now. Every
 * arrangement, at 1024, 1280 and 1512; the live sweep is a29-divider-targets.spec.ts.
 */
const ONE_BACK = [
  'mirror list',
  'stage-cues live',
  'cross-desk list',
  'inner-spine list',
  'paired-bays list',
  'daylight live',
  'reading-desk live',
] as const;

afterEach(() => vi.unstubAllGlobals());

const names = ['top', 'left', 'middle', 'live', 'tool', 'desk', 'wallpaper', 'rail', 'bar'] as const;
const slots: ArrangementSlots = Object.fromEntries(
  names.map((name) => [name, `Owned ${name} body`]),
) as unknown as ArrangementSlots;
const WIDTHS = [1024, 1280, 1512] as const;
const ids = arrangementChoices().map((choice) => choice.id);

function render(arrangement: (typeof ids)[number], width: number): string {
  vi.stubGlobal('window', { innerWidth: width });
  return renderToStaticMarkup(
    createElement(ArrangementGrid, { arrangement, slots, onColumnResize: () => undefined }),
  );
}

describe('a divider stands one pixel back only where the column after it starts a control on its boundary', () => {
  it('reads every arrangement, and the tools’ grid is Daylight’s and Reading desk’s alone', () => {
    expect(ids).toHaveLength(20);
    expect(ids.filter((id) => arrangementGrid(id, 1280).tools === 'grid').sort()).toEqual([
      'daylight',
      'reading-desk',
    ]);
  });

  for (const id of ids)
    for (const width of WIDTHS)
      it(`${id} at ${String(width)}`, () => {
        const markup = render(id, width);
        const grid = arrangementGrid(id, width);
        const columns = arrangementColumns(grid, width);
        for (const divider of columns.dividers) {
          const tag = new RegExp(`<div[^>]*data-arrangement-divider="${divider.column}"[^>]*>`, 'u').exec(
            markup,
          )?.[0];
          const back = (ONE_BACK as readonly string[]).includes(`${id} ${divider.column}`);
          // On its own grid line, after its boundary's tracks, one pixel back where it stands back: placed by the grid,
          // never by a width in pixels from the window's last resize event (sc-a11y-2, a11y-display:72 on reh1's Mac).
          expect(tag, divider.column).toContain(`grid-column-start:${String(divider.boundaryIndex + 1)}`);
          expect(tag, divider.column).toMatch(back ? /left:-1px/u : /left:0(?:px)?[;"]/u);
          if (back) expect(tag, divider.column).toContain('data-arrangement-line-back=""');
          else expect(tag, divider.column).not.toContain('data-arrangement-line-back');
        }
      });
});
