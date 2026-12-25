import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import approved from './arrangement-ip.fixture.json';
import { ArrangementGrid, type ArrangementSlots } from './ArrangementGrid';
import { arrangementColumns } from './columns/arrangement-columns';
import { arrangementChoices, arrangementGrid } from './arrangement-grid';

afterEach(() => vi.unstubAllGlobals());

const originals = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
];
const entries = Object.entries(approved);
const names = ['top', 'left', 'middle', 'live', 'tool', 'desk', 'wallpaper', 'rail', 'bar'] as const;
const slots = Object.fromEntries(
  names.map((name) => [name, `Original ${name} body`]),
) as unknown as ArrangementSlots;

function choice(id: string) {
  const value = arrangementChoices().find((grid) => grid.id === id);
  expect(value, `approved arrangement ${id} is registered`).toBeDefined();
  if (!value) throw new Error(`Missing approved arrangement ${id}`);
  return value;
}

describe('owner-approved I–P physical geometry, independent of palette and saved state', () => {
  it('retains A–H first and all eight approved I–P choices before the approved Q–T batch', () => {
    expect(arrangementChoices().map((grid) => grid.id)).toEqual([
      ...originals,
      ...entries.map(([, entry]) => entry.id),
      'cross-desk',
      'inner-spine',
      'broadcast-bridge',
      'paired-bays',
    ]);
  });

  for (const [letter, fixture] of entries) {
    it(`${letter}: matches exact approved width endpoints, explicit rows and topology`, () => {
      const selected = choice(fixture.id);
      for (const [width, expected] of [
        [1024, fixture.geometry.cols1024],
        [1280, fixture.geometry.cols1280],
      ] as const) {
        const grid = arrangementGrid(selected.id, width);
        expect(grid.name).toBe(fixture.name);
        expect(grid.letter).toBe(letter);
        expect(grid.columns).toEqual(expected);
        expect(grid.rows).toEqual(fixture.geometry.rows);
        expect(grid.areas).toEqual(fixture.geometry.areas);
        expect(grid.tools).toBe(
          fixture.tools === 'rail' ? 'rail' : fixture.tools === 'top bar' ? 'topbar' : 'grid',
        );
        expect(grid.side).toBe(fixture.geometry.soundArea === 'side');
        expect(grid.previewMax).toBe(fixture.geometry.previewMaxWidth[width === 1024 ? 0 : 1]);
        // Saved column adapters must preserve these actual narrow defaults, including K's fourth-column LIVE.
        const displayed = arrangementColumns(grid, width);
        expect(displayed.columns).toEqual(grid.columns);
        expect(displayed.minimumWidth).toBeLessThanOrEqual(1024);
        expect(displayed.dividers).toHaveLength(2);
        for (const divider of displayed.dividers) {
          expect(divider.value).toBeGreaterThanOrEqual(divider.min);
          expect(divider.value).toBeLessThanOrEqual(divider.max);
        }
      }
    });

    it(`${letter}: keeps the actual first/list columns, flow height and every native slot once`, () => {
      const grid = choice(fixture.id);
      const area = fixture.geometry.areas[1]?.split(' ') ?? [];
      const listIndex = area.indexOf('left');
      expect(grid.listColumn).toBe(fixture.geometry.cols1024[listIndex]);
      expect(grid.firstColumn).toBe(fixture.geometry.cols1024[0]);
      expect(grid.wallZone).toBe(fixture.id === 'stage-cues' ? 'right' : 'left');
      const flowHeight = 645 - 54 - 42 - (grid.wallZone === 'right' ? 0 : 36);
      expect(flowHeight).toBe(grid.wallZone === 'right' ? 549 : 513);
      vi.stubGlobal('window', { innerWidth: 1024 });
      const markup = renderToStaticMarkup(
        createElement(ArrangementGrid, {
          arrangement: grid.id,
          slots,
          onColumnResize: () => undefined,
        }),
      );
      for (const name of names) expect(markup.split(`Original ${name} body`)).toHaveLength(2);
      expect(markup.match(/data-testid="pop-place"/gu)).toHaveLength(1);
      expect(markup.match(/role="separator"/gu)).toHaveLength(2);
      const rows = fixture.geometry.rows
        .map((row) => (typeof row === 'number' ? `${row}px` : 'minmax(0, 1fr)'))
        .join(' ');
      expect(markup).toContain(`grid-template-rows:${rows}`);
      expect(markup).toContain(`data-arrangement="${fixture.id}"`);
    });
  }

  it('keeps Stage cues’ centre list meaning and reverses only its left LIVE divider', () => {
    const selected = choice('stage-cues');
    const displayed = arrangementColumns(arrangementGrid(selected.id, 1280), 1280, { list: 320, live: 360 });
    expect(displayed.columns).toEqual([360, 320, '1fr', 58]);
    expect(displayed.firstColumn).toBe(360);
    expect(displayed.dividers.map(({ position, grow }) => ({ position, grow }))).toEqual([
      { position: 680, grow: 1 },
      { position: 360, grow: 1 },
    ]);
  });

  it('resizes Media workbench’s far-right LIVE without changing the intervening tool/Sound column', () => {
    const selected = choice('media-workbench');
    const displayed = arrangementColumns(arrangementGrid(selected.id, 1280), 1280, { list: 290, live: 360 });
    expect(displayed.columns).toEqual([290, '1fr', 290, 360]);
    expect(displayed.liveColumn).toBe(360);
    expect(displayed.dividers[1]).toMatchObject({ position: 920, grow: -1 });
  });

  it('keeps the Laptop deck LIVE splitter out of the upper slides that span both deck columns', () => {
    const selected = choice('laptop-deck');
    vi.stubGlobal('window', { innerWidth: 1024 });
    const markup = renderToStaticMarkup(
      createElement(ArrangementGrid, {
        arrangement: selected.id,
        slots,
        onColumnResize: () => undefined,
      }),
    );
    const liveDivider = /<div[^>]*data-arrangement-divider="live"[^>]*>/u.exec(markup)?.[0];
    expect(liveDivider).toBeDefined();
    expect(liveDivider).toContain('grid-row-start:3');
    expect(liveDivider).toContain('grid-row-end:5');
  });
});
