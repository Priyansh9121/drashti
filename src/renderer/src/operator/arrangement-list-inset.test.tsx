import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArrangementGrid, type ArrangementSlots } from './ArrangementGrid';
import { arrangementColumns } from './arrangement-columns';
import { arrangementChoices, arrangementGrid } from './arrangement-grid';

/*
 * alpha.29 Pro: the playlists' column is even at both ends, 8 px (the approved mock's list head). The divider after it
 * no longer keeps a 24 px empty end in it (the lead's ruling of 16 Dec, option 2): its target lies past the line, and
 * the slot after the line keeps its start clear instead (arrangement-grid.css). Every arrangement, at 1024, 1280, 1512.
 * Not Inner spine (R) and Paired bays (T), where the tool rail meets the line: its 58 px chips are the owner's approved
 * geometry (arrangement-qt.fixture.json), so the list keeps the divider's room there (the lead's ruling of 16 Dec).
 */
const RAIL_AFTER_LIST = ['inner-spine', 'paired-bays'];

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
        // (chat-pop.spec.ts), as it takes back the divider's end (arrangement-grid.css).
        const place = /<div[^>]*data-testid="pop-place"[^>]*>/u.exec(markup)?.[0] ?? '';
        if (after.has('middle')) expect(place).toContain('margin-inline-start:-12px');
        else expect(place).not.toContain('margin-inline-start');
      });

  // Inner spine (R) and Paired bays (T): the tool rail straight after the list, its chips across its whole 58 px. It
  // keeps the owner's 58 there, as everywhere: no room taken from it or given to it.
  for (const width of WIDTHS)
    it(`at ${String(width)}: the rail straight after the list is R's and T's alone, and every rail keeps its 58 px`, () => {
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
      for (const [id, , column] of rails) expect(column, id).toBe(58);
    });

  it('without resizing (Simple Mode’s own grid has no dividers) nothing is marked', () => {
    vi.stubGlobal('window', { innerWidth: 1280 });
    const markup = renderToStaticMarkup(createElement(ArrangementGrid, { arrangement: 'console', slots }));
    expect(markup).not.toContain('data-arrangement-after-list');
    expect(markup).not.toContain('data-arrangement-gutter');
  });
});
