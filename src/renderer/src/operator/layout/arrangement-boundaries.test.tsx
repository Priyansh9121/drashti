import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { freshWindow, endWindow } from '../../help/fresh-window';
import type { ArrangementSlots } from './ArrangementGrid';

afterEach(endWindow);

async function markup(withQuick = false) {
  freshWindow('pro', false);
  const [{ ArrangementGrid }, { Header }, { LayerBar }] = await Promise.all([
    import('./ArrangementGrid'),
    import('../top-bar/Header'),
    import('../live/LayerBar'),
  ]);
  const slots: ArrangementSlots = {
    top: createElement(Header, { platform: 'darwin', arranged: true, onOpenScreens: () => undefined }),
    left: null,
    middle: null,
    live: null,
    tool: null,
    desk: null,
    wallpaper: null,
    bar: createElement(LayerBar, { platform: 'darwin', arranged: true, run: () => undefined }),
    quickBar: withQuick ? createElement('nav', { 'data-test-quick': '' }) : null,
  };
  return renderToStaticMarkup(createElement(ArrangementGrid, { arrangement: 'console', slots }));
}

describe('canonical boundaries around native bar markup, not runtime fit proof', () => {
  it('adds exactly two inaccessible noninteractive separator faces around the actual native bars', async () => {
    const html = await markup();
    const faces = html.match(/<span[^>]*data-arrangement-boundary="(?:top|bar)"[^>]*>/gu) ?? [];
    expect(faces).toHaveLength(2);
    for (const face of faces) {
      expect(face).toContain('aria-hidden="true"');
      expect(face).not.toMatch(/tabindex|role="button"/u);
    }
    expect(html.match(/data-testid="app-header"/gu)).toHaveLength(1);
    expect(html.match(/data-testid="layer-bar"/gu)).toHaveLength(1);
  });
  it('keeps the native clear strip in its54px host after the optional Quick row', async () => {
    const html = await markup(true);
    expect(html).toContain('arrangement-clear-host');
    expect(html.indexOf('data-test-quick')).toBeLessThan(html.indexOf('arrangement-clear-host'));
    expect(html.indexOf('data-testid="layer-bar"')).toBeLessThan(
      html.indexOf('data-arrangement-boundary="bar"'),
    );
    expect(html).toContain('grid-template-rows:56px minmax(0, 1fr) 48px auto');
  });
});
