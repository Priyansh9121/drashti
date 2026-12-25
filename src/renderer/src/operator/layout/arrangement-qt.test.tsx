import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import approved from './arrangement-qt.fixture.json';
import { ArrangementGrid, type ArrangementSlots } from './ArrangementGrid';
import { arrangementColumns } from './columns/arrangement-columns';
import { arrangementChoices, arrangementGrid } from './arrangement-grid';

const original = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
  'companion-desk',
  'reading-desk',
  'media-workbench',
  'laptop-deck',
  'lyrics-desk',
  'video-watch',
  'stage-cues',
  'room-to-read',
];
const slots: ArrangementSlots = {
  top: 'Native Header',
  left: 'Native Library and flow',
  middle: 'Native slides',
  live: 'Native LIVE',
  tool: 'Native open tool',
  desk: 'Native Sound',
  wallpaper: 'Native Wallpaper',
  rail: 'Native tool rail',
  bar: 'Native clear strip',
};
function choice(id: string) {
  const entry = arrangementChoices().find((grid) => grid.id === id);
  expect(entry, `${id}: exact owner-approved geometry is registered`).toBeDefined();
  if (!entry) throw new Error(`Missing approved geometry ${id}`);
  return entry;
}

describe('approved Q–T parent grids without a borrowed role map or new controller', () => {
  it('preserves all sixteen choices and appends only the four exact approved identities', () => {
    expect(arrangementChoices().map((entry) => entry.id)).toEqual([
      ...original,
      ...Object.values(approved).map((entry) => entry.id),
    ]);
  });
  for (const [letter, fixture] of Object.entries(approved)) {
    it(`${letter}: keeps literal rows, areas, columns and preview caps at both approved endpoints`, () => {
      const selected = choice(fixture.id);
      for (const [width, columns, preview] of [
        [1024, fixture.geometry.cols1024, fixture.geometry.previewMaxWidth[0]],
        [1280, fixture.geometry.cols1280, fixture.geometry.previewMaxWidth[1]],
      ] as const) {
        const grid = arrangementGrid(selected.id, width);
        expect(grid.name).toBe(fixture.name);
        expect(grid.letter).toBe(letter);
        expect(grid.columns).toEqual(columns);
        expect(grid.rows).toEqual(fixture.geometry.rows);
        expect(grid.areas).toEqual(fixture.geometry.areas);
        expect(grid.previewMax).toBe(preview);
        expect(arrangementColumns(grid, width).columns).toEqual(columns);
      }
    });
    it(`${letter}: mounts each existing region once and puts explicit Sound in its independent grid foot`, () => {
      const grid = choice(fixture.id);
      const html = renderToStaticMarkup(createElement(ArrangementGrid, { arrangement: grid.id, slots }));
      for (const value of Object.values(slots)) expect(html.split(String(value))).toHaveLength(2);
      const desk = /<div[^>]*data-arrangement-slot="desk"[^>]*>/u.exec(html)?.[0];
      if (fixture.geometry.soundArea === 'desk') expect(desk).toContain('grid-area:desk');
      else expect(desk).not.toContain('grid-area:desk');
      const wall = /<div[^>]*data-arrangement-slot="wallpaper"[^>]*>/u.exec(html)?.[0];
      expect(wall).toContain(`data-zone="${letter === 'Q' ? 'side' : letter === 'T' ? 'middle' : 'left'}"`);
      expect(html.match(/data-testid="pop-place"/gu)).toHaveLength(1);
    });
    it(`${letter}: clamps hostile saved widths while preserving its actual fixed tracks and two native splitters`, () => {
      const selected = choice(fixture.id);
      for (const width of [1024, 1280]) {
        const grid = arrangementGrid(selected.id, width);
        for (const saved of [
          { list: 1e6, live: 1e6 },
          { list: 1e6, live: 0 },
          { list: -1, live: -1 },
        ]) {
          const columns = arrangementColumns(grid, width, saved);
          expect(columns.minimumWidth).toBeLessThanOrEqual(1024);
          expect(columns.dividers).toHaveLength(2);
          expect(new Set(columns.dividers.map((divider) => divider.boundaryIndex)).size).toBe(2);
          for (const divider of columns.dividers) {
            expect(divider.boundaryIndex).toBeGreaterThan(0);
            expect(divider.boundaryIndex).toBeLessThan(grid.columns.length);
            expect(divider.rowStart).toBeGreaterThan(1);
            expect(divider.rowEnd).toBeLessThanOrEqual(grid.rows.length);
            expect(divider.value).toBeGreaterThanOrEqual(divider.min);
            expect(divider.value).toBeLessThanOrEqual(divider.max);
          }
          const sideIndex = grid.sideIndex;
          const narrow = choice(fixture.id);
          if (sideIndex !== null) {
            expect(columns.columns[sideIndex]).toBeGreaterThanOrEqual(Number(narrow.columns[sideIndex]));
          }
          if (grid.railIndex !== null)
            expect(columns.columns[grid.railIndex]).toBe(
              grid.id === 'console' ? (width === 1024 ? 72 : 84) : 58,
            );
        }
      }
    });
  }
  it('Q: both handles use distinct real boundaries and the rightmost fractional LIVE never reaches into Header', () => {
    const selected = choice('cross-desk');
    const grid = arrangementGrid(selected.id, 1280);
    const geometry = arrangementColumns(grid, 1280, { list: 300, live: 600 });
    expect(geometry.columns).toEqual([380, 300, '1fr']);
    expect(
      geometry.dividers.map((divider) => [
        divider.column,
        divider.boundaryIndex,
        divider.grow,
        divider.position,
      ]),
    ).toEqual([
      ['list', 1, -1, 380],
      ['live', 2, -1, 680],
    ]);
    expect(geometry.dividers.every((divider) => divider.rowStart === 2)).toBe(true);
  });
  it('T: a wide saved list cannot steal the open tool’s original250px minimum beside the internal rail', () => {
    const selected = choice('paired-bays');
    const grid = arrangementGrid(selected.id, 1280);
    const result = arrangementColumns(grid, 1280, { list: 1e6, live: 386 });
    expect(result.columns).toEqual([258, 328, 58, '1fr', 250]);
  });
});
