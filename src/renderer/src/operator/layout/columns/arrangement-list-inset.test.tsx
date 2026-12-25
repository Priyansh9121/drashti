import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArrangementGrid, type ArrangementSlots } from '../ArrangementGrid';
import { arrangementColumns } from './arrangement-columns';
import { arrangementChoices, arrangementGrid } from '../arrangement-grid';

/*
 * alpha.29 Pro: the playlists' column is even at both ends, 8 px (the approved mock's list head). The divider after it
 * no longer keeps a 24 px empty end in it (the lead's ruling of 16 Dec, option 2): its target straddles the line, 8 px
 * back over the list's body, which ends 8 px short of the line (arrangement-left.css), and 16 px on, over the start of
 * the slot after the line, which keeps that clear (arrangement-grid.css). Every arrangement, at 1024, 1280, 1512.
 * Not Inner spine (R) and Paired bays (T), where the tool rail meets the line: its 58 px chips are the owner's approved
 * geometry (arrangement-qt.fixture.json), so the list keeps the divider's room there (the lead's ruling of 16 Dec), and
 * the divider stands on the list's last pixel, its target wholly in that room, off the chips; so do the dividers just
 * before the list (D, O, Q), whose open playlist's rows start on the boundary's pixel.
 */
const RAIL_AFTER_LIST = ['inner-spine', 'paired-bays'];
/** The dividers on the list's edges whose next column starts a control on the boundary's pixel: one pixel back. */
const ONE_BACK = [
  'inner-spine list',
  'paired-bays list',
  'mirror list',
  'cross-desk list',
  'stage-cues live',
];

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

/** The opening tag of the element that holds an area of the grid. */
function host(markup: string, area: string, side: boolean, liveArea: string): string {
  const mark =
    area === 'left'
      ? 'data-testid="column-left"'
      : area === 'middle'
        ? 'data-testid="column-middle"'
        : area === liveArea
          ? side
            ? 'data-arrangement-slot="live"'
            : 'data-testid="column-right"'
          : area === 'side'
            ? 'class="arrangement-side"'
            : `data-arrangement-slot="${area}"`;
  const tag = new RegExp(`<div[^>]*${mark}[^>]*>`, 'u').exec(markup)?.[0];
  if (tag === undefined) throw new Error(`no host for ${area}`);
  return tag;
}

describe('the playlists’ column keeps no divider room of its own', () => {
  it('reads every arrangement', () => expect(ids).toHaveLength(20));

  for (const id of ids)
    for (const width of WIDTHS)
      it(`${id} at ${String(width)}: the list has no end gutter but beside the rail; what follows a divider after it keeps its start clear`, () => {
        const markup = render(id, width);
        const grid = arrangementGrid(id, width);
        const columns = arrangementColumns(grid, width);
        const railed = RAIL_AFTER_LIST.includes(id);
        const left = host(markup, 'left', grid.side, grid.liveArea);
        if (railed) expect(left).toContain('data-arrangement-gutter="end"');
        else expect(left).not.toContain('data-arrangement-gutter');
        const after = new Set(
          columns.dividers
            .filter((divider) => divider.zone === 'left' && !railed)
            .flatMap((divider) =>
              grid.areas.flatMap((row) => {
                const cells = row.split(' ');
                const next = cells[divider.boundaryIndex];
                return cells[divider.boundaryIndex - 1] === 'left' && next !== undefined && next !== 'wall'
                  ? [next]
                  : [];
              }),
            ),
        );
        const others = ['middle', grid.liveArea, 'side', 'desk', 'rail'].filter(
          (area) => !after.has(area) && grid.areas.some((row) => row.split(' ').includes(area)),
        );
        // The list's body ends 8 px short of the line wherever the target straddles it.
        if (after.size > 0) expect(left).toContain('data-arrangement-before-line=""');
        else expect(left).not.toContain('data-arrangement-before-line');
        for (const area of after)
          expect(host(markup, area, grid.side, grid.liveArea), `${area} after the list`).toContain(
            'data-arrangement-after-list=""',
          );
        for (const area of others)
          expect(host(markup, area, grid.side, grid.liveArea), area).not.toContain(
            'data-arrangement-after-list',
          );
        // The divider after the list keeps its target past its line (not beside the rail), and no other divider does.
        const dividers = markup.match(/class="arrangement-divider"[^>]*>/gu) ?? [];
        expect(dividers.filter((tag) => tag.includes('data-arrangement-past-line')).length).toBe(
          after.size > 0 ? 1 : 0,
        );
        for (const tag of dividers.filter((line) => line.includes('data-arrangement-past-line')))
          expect(tag).toContain('data-zone="left"');
        // The chat card's place takes the middle's clear start back, so the card stays centred on the whole middle
        // (chat-pop.spec.ts), as it takes back the divider's end (arrangement-grid.css): 4 px, all the middle gives.
        const place = /<div[^>]*data-testid="pop-place"[^>]*>/u.exec(markup)?.[0] ?? '';
        if (after.has('middle')) expect(place).toContain('margin-inline-start:-4px');
        else expect(place).not.toContain('margin-inline-start');
        // The dividers on the list's edges stand on their boundary's pixel, but where what follows the line starts on
        // that pixel: the rail after the list (R, T), the list after a divider (D, O, Q). There one stands one back, on
        // the last pixel of the column before, its target in the 24 px that column keeps empty, so no control past
        // the line loses a pixel.
        for (const divider of columns.dividers) {
          const edge = grid.areas.some((row) => {
            const cells = row.split(' ');
            return (
              (cells[divider.boundaryIndex - 1] === 'left') !== (cells[divider.boundaryIndex] === 'left')
            );
          });
          if (!edge) continue;
          const tag = new RegExp(`<div[^>]*data-arrangement-divider="${divider.column}"[^>]*>`, 'u').exec(
            markup,
          )?.[0];
          const back = grid.areas.some((row) => {
            const cells = row.split(' ');
            const before = cells[divider.boundaryIndex - 1];
            const next = cells[divider.boundaryIndex];
            return (before === 'left' && next === 'rail') || (before !== 'left' && next === 'left');
          });
          expect(back, `${divider.column} one back`).toBe(ONE_BACK.includes(`${id} ${divider.column}`));
          // On its own grid line, after its boundary's tracks, one pixel back where it stands back: placed by the grid,
          // never by a width in pixels from the window's last resize event (sc-a11y-2, a11y-display:72 on reh1's Mac).
          expect(tag, divider.column).toContain(`grid-column-start:${String(divider.boundaryIndex + 1)}`);
          expect(tag, divider.column).toMatch(back ? /left:-1px/u : /left:0(?:px)?[;"]/u);
          if (back) expect(tag, divider.column).toContain('data-arrangement-line-back=""');
          else expect(tag, divider.column).not.toContain('data-arrangement-line-back');
        }
      });

  // Inner spine (R) and Paired bays (T): the tool rail straight after the list, its chips across its whole 58 px. It
  // keeps the owner's 58 there, as everywhere: no room taken from it or given to it.
  for (const width of WIDTHS)
    it(`at ${String(width)}: the rail straight after the list is R's and T's alone, and Console has its approved room and legacy rails keep 58 px`, () => {
      const rails = arrangementChoices().flatMap((choice) => {
        const grid = arrangementGrid(choice.id, width);
        const at = grid.areas.map((row) => row.split(' ').indexOf('rail')).find((index) => index >= 0);
        if (at === undefined) return [];
        const afterList = grid.areas.some((row) => {
          const cells = row.split(' ');
          return cells[at] === 'rail' && cells[at - 1] === 'left';
        });
        return [[choice.id, afterList, grid.columns[at]] as const];
      });
      expect(rails.filter(([, afterList]) => afterList).map(([id]) => id)).toEqual(RAIL_AFTER_LIST);
      for (const [id, , column] of rails)
        expect(column, id).toBe(id === 'console' ? (width === 1024 ? 72 : 84) : 58);
    });

  it('without resizing (Simple Mode’s own grid has no dividers) nothing is marked', () => {
    vi.stubGlobal('window', { innerWidth: 1280 });
    const markup = renderToStaticMarkup(createElement(ArrangementGrid, { arrangement: 'console', slots }));
    expect(markup).not.toContain('data-arrangement-after-list');
    expect(markup).not.toContain('data-arrangement-gutter');
    expect(markup).not.toContain('data-arrangement-before-line');
  });
});
