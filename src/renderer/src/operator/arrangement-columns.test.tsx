import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import type * as ReactModule from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Splitter } from '../ui/Splitter';
import { ArrangementGrid, type ArrangementSlots } from './ArrangementGrid';
import { arrangementChoices, arrangementGrid } from './arrangement-grid';
import { arrangementColumns } from './arrangement-columns';

vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => number) => snapshot(),
}));
afterEach(() => vi.unstubAllGlobals());

const ids = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
] as const;
const slots: ArrangementSlots = {
  top: null,
  left: null,
  middle: null,
  live: null,
  tool: null,
  desk: null,
  wallpaper: null,
  rail: null,
  bar: null,
};

function elements(node: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [node, ...Children.toArray(node.props['children'] as ReactNode).flatMap(elements)];
}

describe('controlled arrangement column widths retain alpha28 resize behavior', () => {
  for (const id of ids) {
    it(`${id}: retains the approved default geometry and both named, bounded dividers`, () => {
      const grid = arrangementGrid(id, 1280);
      const columns = arrangementColumns(grid, 1280);
      expect(columns.columns).toEqual(grid.columns);
      expect(columns.dividers.map((divider) => divider.label)).toEqual([
        'Resize the playlists',
        'Resize the live column',
      ]);
      for (const divider of columns.dividers) {
        expect(divider.value).toBeGreaterThanOrEqual(divider.min);
        expect(divider.value).toBeLessThanOrEqual(divider.max);
        expect(divider.position).toBeGreaterThan(0);
        expect(divider.position).toBeLessThan(1280);
      }
    });
  }

  it('clamps displayed sizes without mutating saved intent, then restores that intent in a wider window', () => {
    const saved = Object.freeze({ list: 316, live: 500 });
    const narrow = arrangementColumns(arrangementGrid('console', 1024), 1024, saved);
    expect(narrow.columns).toEqual([232, '1fr', 320, 72]);
    expect(1024 - narrow.listColumn - narrow.liveColumn - 72).toBe(400);
    const wide = arrangementColumns(arrangementGrid('console', 1512), 1512, saved);
    expect(wide.columns).toEqual([316, '1fr', 500, 84]);
    expect(saved).toEqual({ list: 316, live: 500 });
  });

  it('keeps the mirrored list and LIVE sizing meanings while reversing their physical drag direction', () => {
    const grid = arrangementColumns(arrangementGrid('mirror', 1280), 1280, { list: 316, live: 380 });
    expect(grid.columns).toEqual([380, '1fr', 316]);
    expect(grid.firstColumn).toBe(380);
    expect(grid.listColumn).toBe(316);
    expect(grid.dividers.map(({ grow, position }) => ({ grow, position }))).toEqual([
      { grow: -1, position: 964 },
      { grow: 1, position: 380 },
    ]);
  });

  it('sizes the central LIVE area in Studio/Big LIVE rather than misusing its saved width as the side-tool width', () => {
    for (const [id, rail] of [
      ['studio', 58],
      ['big-live', 0],
    ] as const) {
      const grid = arrangementColumns(arrangementGrid(id, 1280), 1280, { list: 236, live: 500 });
      expect(grid.liveColumn).toBe(500);
      expect(grid.columns[2]).toBe(1280 - 236 - 500 - rail);
      expect(grid.dividers[1]).toMatchObject({ column: 'live', value: 500, position: 736, grow: 1 });
    }
  });

  it('keeps the existing 400px middle budget and each approved narrow side/list minimum at supported sizes', () => {
    for (const id of ids)
      for (const width of [1008, 1024, 1280]) {
        const base = arrangementGrid(id, width);
        const grid = arrangementColumns(base, width, { list: 520, live: 620 });
        const listMin = arrangementGrid(id, 1024).listColumn;
        expect(grid.listColumn, `${id} at ${width}`).toBeGreaterThanOrEqual(listMin);
        const fixed = grid.columns.reduce<number>(
          (sum, column) => sum + (typeof column === 'number' ? column : 0),
          0,
        );
        expect(width - fixed, `${id} at ${width}`).toBeGreaterThanOrEqual(400);
        if (base.side)
          expect(grid.columns[2], `${id} side at ${width}`).toBeGreaterThanOrEqual(
            Number(arrangementGrid(id, 1024).columns[2]),
          );
      }
  });

  it('uses current defaults for null/invalid widths without writing a replacement saved setting', () => {
    const base = arrangementGrid('console', 1280);
    expect(arrangementColumns(base, 1280, { list: Number.NaN, live: null }).columns).toEqual(base.columns);
    expect(arrangementColumns(base, 1280, { live: Number.POSITIVE_INFINITY }).columns).toEqual(base.columns);
  });
});

describe('the scaffold delegates both existing splitter controls to App', () => {
  it('keeps every approved divider out of the grid tracks even when density styling makes zones relative', () => {
    vi.stubGlobal('window', { innerWidth: 1024 });
    for (const { id } of arrangementChoices()) {
      const tree = elements(ArrangementGrid({ arrangement: id, slots, onColumnResize: () => undefined }));
      const dividers = tree.filter((element) => element.props['data-arrangement-divider'] !== undefined);
      expect(dividers, id).toHaveLength(2);
      for (const divider of dividers)
        expect(divider.props['style'], id).toMatchObject({ position: 'absolute' });
    }
  });

  it('renders exactly two canonical keyboard/pointer separators when controlled sizing is supplied', () => {
    vi.stubGlobal('window', { innerWidth: 1280 });
    const markup = renderToStaticMarkup(
      createElement(ArrangementGrid, {
        arrangement: 'console',
        slots,
        columnSizes: { list: 316, live: 380 },
        onColumnResize: () => undefined,
      }),
    );
    expect(markup.match(/role="separator"/gu)).toHaveLength(2);
    expect(markup.match(/splitter-column-target/gu)).toHaveLength(2);
    expect(markup).toContain('aria-label="Resize the playlists"');
    expect(markup).toContain('aria-label="Resize the live column"');
    expect(markup).toContain('--arrangement-first-column:316px');
    expect(markup).toContain('--arrangement-list-column:316px');
  });

  it('delegates numeric resizing and preserves the existing live-null/default versus numeric list reset', () => {
    vi.stubGlobal('window', { innerWidth: 1280 });
    const onColumnResize = vi.fn();
    const tree = elements(
      ArrangementGrid({
        arrangement: 'console',
        slots,
        columnSizes: { list: 316, live: 380 },
        onColumnResize,
      }),
    );
    const dividers = tree.filter((element) => element.type === Splitter);
    expect(dividers).toHaveLength(2);
    const list = dividers[0]?.props;
    const live = dividers[1]?.props;
    (list?.['onChange'] as ((width: number) => void) | undefined)?.(300);
    (live?.['onChange'] as ((width: number) => void) | undefined)?.(420);
    (list?.['onReset'] as (() => void) | undefined)?.();
    (live?.['onReset'] as (() => void) | undefined)?.();
    expect(onColumnResize.mock.calls).toEqual([
      ['list', 300],
      ['live', 420],
      ['list', 280],
      ['live', null],
    ]);
  });

  it('stops the first-column grab target above Wallpaper, including the mirrored LIVE column', () => {
    vi.stubGlobal('window', { innerWidth: 1024 });
    for (const id of ids) {
      const tree = elements(ArrangementGrid({ arrangement: id, slots, onColumnResize: () => undefined }));
      const list = tree.find((element) => element.props['data-arrangement-divider'] === 'list');
      const live = tree.find((element) => element.props['data-arrangement-divider'] === 'live');
      expect(list?.props['style']).toMatchObject({
        top: id === 'console' ? 56 : 54,
        bottom: id === 'console' ? 102 : id === 'mirror' ? 42 : 78,
      });
      expect(live?.props['style']).toMatchObject({
        top: id === 'console' ? 56 : 54,
        bottom: id === 'console' ? 54 : id === 'mirror' ? 78 : 42,
      });
    }
  });
});
