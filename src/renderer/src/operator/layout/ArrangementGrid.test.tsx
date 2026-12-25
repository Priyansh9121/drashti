import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArrangementGrid, RAIL_WIDTH, type ArrangementSlots } from './ArrangementGrid';

afterEach(() => vi.unstubAllGlobals());

const names = ['top', 'left', 'middle', 'live', 'tool', 'desk', 'wallpaper', 'rail', 'bar'] as const;
const slots: ArrangementSlots = Object.fromEntries(
  names.map((name) => [name, `Owned ${name} body`]),
) as unknown as ArrangementSlots;

function render(width = 1024): string {
  vi.stubGlobal('window', { innerWidth: width });
  return renderToStaticMarkup(createElement(ArrangementGrid, { slots }));
}

describe('the arrangement scaffold hosts existing region bodies', () => {
  it('supplies every named host and body once without changing the region tree', () => {
    const markup = render();
    expect(markup).toContain('data-arrangement="console"');
    expect(markup.match(/data-arrangement-slot="[^"]+"/gu)).toEqual(
      names.map((name) => `data-arrangement-slot="${name}"`),
    );
    for (const name of names) expect(markup.split(`Owned ${name} body`)).toHaveLength(2);
    expect(markup).toContain('data-window-width="1024"');
    expect(markup).toContain('data-testid="column-left"');
    expect(markup).toContain('data-testid="column-middle"');
    expect(markup).toContain('data-testid="column-right"');
  });

  it('keeps the middle popup anchor after the middle body, outside its scroller', () => {
    const markup = render();
    expect(markup).toMatch(/Owned middle body<div[^>]*data-testid="pop-place"[^>]*><\/div><\/div>/u);
    expect(markup.match(/data-testid="pop-place"/gu)).toHaveLength(1);
  });

  it('gives each region its own ground, and the tools a rail at the far right', () => {
    const markup = render(1280);
    expect(markup).toContain('--arrangement-first-column:280px');
    for (const [slot, zone] of [
      ['left', 'left'],
      ['wallpaper', 'left'],
      ['middle', 'middle'],
      ['live', 'right'],
      ['tool', 'right'],
      ['desk', 'desk'],
      ['rail', 'top'],
      ['bar', 'bar'],
    ] as const)
      expect(markup, slot).toMatch(
        new RegExp(`data-arrangement-slot="${slot}"[^>]*data-zone="${zone}"`, 'u'),
      );
    const rail = /<div([^>]*data-arrangement-slot="rail"[^>]*)>/u.exec(markup)?.[1];
    expect(rail).toBeDefined();
    expect(rail).not.toMatch(/\bhidden/u);
  });

  it('folds the playlists’ column to its rail in one track, and Clear all keeps the width it has under the open list', () => {
    const draw = (leftFolded: boolean, width: number) => {
      vi.stubGlobal('window', { innerWidth: width });
      return renderToStaticMarkup(
        createElement(ArrangementGrid, {
          slots,
          columnSizes: { list: 300 },
          onColumnResize: () => undefined,
          leftFolded,
          leftEdge: 'Round key',
        }),
      );
    };
    const columns = (markup: string) => /grid-template-columns:([^;"]+)/u.exec(markup)?.[1]?.split(' ') ?? [];
    for (const width of [1024, 1280, 1440]) {
      const [open, folded] = [draw(false, width), draw(true, width)];
      const list = columns(open)[0] ?? '';
      expect(columns(folded), String(width)).toEqual([`${String(RAIL_WIDTH)}px`, ...columns(open).slice(1)]);
      for (const markup of [open, folded]) {
        expect(markup).toContain(`--arrangement-first-column:${list}`);
        // What the list was laid out for stays its own, so that nothing in it is laid out anew.
        expect(markup).toContain(`--left-open:${list}`);
        // Its key is there both ways, before the list as the keyboard goes.
        expect(markup.indexOf('Round key')).toBeLessThan(markup.indexOf('Owned left body'));
      }
      expect(open).toContain('data-arrangement-divider="list"');
      expect(folded, 'no width to drag').not.toContain('data-arrangement-divider="list"');
      expect(folded).toContain('data-arrangement-divider="live"');
    }
  });
});
