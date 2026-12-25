import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import type * as ReactModule from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Splitter } from '../../../ui/panels/Splitter';
import { ArrangementGrid, type ArrangementSlots } from '../ArrangementGrid';
import { arrangementGrid } from '../arrangement-grid';
import { arrangementColumns } from './arrangement-columns';

vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => number) => snapshot(),
}));
afterEach(() => vi.unstubAllGlobals());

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
  it('retains the approved default geometry and both named, bounded dividers', () => {
    const grid = arrangementGrid(1280);
    const columns = arrangementColumns(grid, 1280);
    expect(columns.columns).toEqual(grid.columns);
    expect(
      columns.dividers.map(({ column, label, position, grow }) => ({ column, label, position, grow })),
    ).toEqual([
      { column: 'list', label: 'Resize the playlists', position: 280, grow: 1 },
      { column: 'live', label: 'Resize the live column', position: 1280 - 84 - 372, grow: -1 },
    ]);
    for (const divider of columns.dividers) {
      expect(divider.value).toBeGreaterThanOrEqual(divider.min);
      expect(divider.value).toBeLessThanOrEqual(divider.max);
    }
  });

  it('clamps displayed sizes without mutating saved intent, then restores that intent in a wider window', () => {
    const saved = Object.freeze({ list: 316, live: 500 });
    const narrow = arrangementColumns(arrangementGrid(1024), 1024, saved);
    expect(narrow.columns).toEqual([232, '1fr', 320, 72]);
    expect(1024 - narrow.listColumn - narrow.liveColumn - 72).toBe(400);
    const wide = arrangementColumns(arrangementGrid(1512), 1512, saved);
    expect(wide.columns).toEqual([316, '1fr', 500, 84]);
    expect(saved).toEqual({ list: 316, live: 500 });
  });

  it('keeps the existing 400px middle budget and each column’s approved narrow width at supported sizes', () => {
    for (const width of [1008, 1024, 1280]) {
      const grid = arrangementColumns(arrangementGrid(width), width, { list: 520, live: 620 });
      expect(grid.listColumn, String(width)).toBeGreaterThanOrEqual(232);
      expect(grid.liveColumn, String(width)).toBeGreaterThanOrEqual(304);
      const fixed = grid.columns.reduce<number>(
        (sum, column) => sum + (typeof column === 'number' ? column : 0),
        0,
      );
      expect(width - fixed, String(width)).toBeGreaterThanOrEqual(400);
    }
  });

  it('uses current defaults for null/invalid widths without writing a replacement saved setting', () => {
    const base = arrangementGrid(1280);
    expect(arrangementColumns(base, 1280, { list: Number.NaN, live: null }).columns).toEqual(base.columns);
    expect(arrangementColumns(base, 1280, { live: Number.POSITIVE_INFINITY }).columns).toEqual(base.columns);
  });
});

describe('the scaffold delegates both existing splitter controls to App', () => {
  it('keeps every approved divider out of the grid tracks even when density styling makes zones relative', () => {
    vi.stubGlobal('window', { innerWidth: 1024 });
    const tree = elements(ArrangementGrid({ slots, onColumnResize: () => undefined }));
    const dividers = tree.filter((element) => element.props['data-arrangement-divider'] !== undefined);
    expect(dividers).toHaveLength(2);
    for (const divider of dividers) expect(divider.props['style']).toMatchObject({ position: 'absolute' });
  });

  it('renders exactly two canonical keyboard/pointer separators when controlled sizing is supplied', () => {
    vi.stubGlobal('window', { innerWidth: 1280 });
    const markup = renderToStaticMarkup(
      createElement(ArrangementGrid, {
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
  });

  it('delegates numeric resizing and preserves the existing live-null/default versus numeric list reset', () => {
    vi.stubGlobal('window', { innerWidth: 1280 });
    const onColumnResize = vi.fn();
    const tree = elements(
      ArrangementGrid({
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

  it('stops the first-column grab target above Wallpaper', () => {
    vi.stubGlobal('window', { innerWidth: 1024 });
    const tree = elements(ArrangementGrid({ slots, onColumnResize: () => undefined }));
    const list = tree.find((element) => element.props['data-arrangement-divider'] === 'list');
    const live = tree.find((element) => element.props['data-arrangement-divider'] === 'live');
    expect(list?.props['style']).toMatchObject({ top: 56, bottom: 102 });
    expect(live?.props['style']).toMatchObject({ top: 56, bottom: 54 });
  });
});
