import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArrangementGrid, type ArrangementSlots } from './ArrangementGrid';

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
const names = ['top', 'left', 'middle', 'live', 'tool', 'desk', 'wallpaper', 'rail', 'bar'] as const;
const slots: ArrangementSlots = Object.fromEntries(
  names.map((name) => [name, `Owned ${name} body`]),
) as unknown as ArrangementSlots;

function render(arrangement: (typeof ids)[number], width = 1024): string {
  vi.stubGlobal('window', { innerWidth: width });
  return renderToStaticMarkup(createElement(ArrangementGrid, { arrangement, slots }));
}

describe('the arrangement scaffold hosts existing region bodies', () => {
  for (const id of ids) {
    it(`${id}: supplies every named host and body once without changing the region tree`, () => {
      const markup = render(id);
      expect(markup).toContain(`data-arrangement="${id}"`);
      expect(markup.match(/data-arrangement-slot="[^"]+"/gu)).toEqual(
        names.map((name) => `data-arrangement-slot="${name}"`),
      );
      for (const name of names) expect(markup.split(`Owned ${name} body`)).toHaveLength(2);
      expect(markup).toContain('data-window-width="1024"');
      expect(markup).toContain('data-testid="column-left"');
      expect(markup).toContain('data-testid="column-middle"');
      expect(markup).toContain('data-testid="column-right"');
    });
  }

  it('keeps the middle popup anchor after the middle body, outside its scroller', () => {
    const markup = render('studio');
    expect(markup).toMatch(/Owned middle body<div[^>]*data-testid="pop-place"[^>]*><\/div><\/div>/u);
    expect(markup.match(/data-testid="pop-place"/gu)).toHaveLength(1);
  });

  it('publishes the physical first-column width separately from the mirrored list width', () => {
    const markup = render('mirror', 1280);
    expect(markup).toContain('--arrangement-first-column:340px');
    expect(markup).toContain('--arrangement-list-column:258px');
    expect(markup).toMatch(/data-arrangement-slot="wallpaper"[^>]*data-zone="right"/u);
    expect(markup).toMatch(/data-arrangement-slot="left"[^>]*data-zone="left"/u);
  });

  it('gives the desk its own ground and the side its actual F/G ground', () => {
    for (const id of ['studio', 'big-live'] as const) {
      expect(render(id)).toMatch(/data-arrangement-slot="tool"[^>]*data-zone="side"/u);
      expect(render(id)).toMatch(/data-arrangement-slot="desk"[^>]*data-zone="desk"/u);
    }
    expect(render('console')).toMatch(/data-arrangement-slot="tool"[^>]*data-zone="right"/u);
  });

  it('exposes the approved far-right rail in Console, Night and Studio', () => {
    for (const id of ids) {
      const rail = /<div([^>]*data-arrangement-slot="rail"[^>]*)>/u.exec(render(id))?.[1];
      expect(rail).toBeDefined();
      expect(/\bhidden/u.test(rail ?? ''), id).toBe(id !== 'console' && id !== 'night' && id !== 'studio');
    }
  });
});
