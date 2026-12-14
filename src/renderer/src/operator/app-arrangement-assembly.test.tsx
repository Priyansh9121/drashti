import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import appSource from './App.tsx?raw';
import nativeDialogs from './app-native-dialogs.fixture.txt?raw';
import { ArrangementGrid, type ArrangementSlots } from './ArrangementGrid';

const space = (text: string) => text.replace(/\s+/gu, ' ').trim();
const proSource = appSource.slice(appSource.indexOf('function ProApp('));
const slots: ArrangementSlots = {
  top: null,
  left: null,
  middle: 'Native slides',
  live: null,
  tool: null,
  desk: null,
  wallpaper: 'Native Wallpaper',
  bar: 'Native clear strip',
};

describe('the real operator App assembles the single canonical arrangement body', () => {
  it('mounts one canonical arrangement composition from Main selection and existing column keys', () => {
    expect(proSource.match(/<ArrangementLiveTools\b/gu)).toHaveLength(1);
    expect(proSource).toContain('useArrangementSelection()');
    expect(proSource).toContain('useArrangementColumnState()');
    expect(proSource).toContain('arrangement={arrangement}');
    expect(proSource).toContain('columnSizes={columnSizes}');
    expect(proSource).toContain('onColumnResize={onColumnResize}');
    expect(proSource).not.toMatch(/<(?:Columns|LeftColumn|ToolDock)\b/u);
    expect(proSource).not.toMatch(/localStorage|chooseArrangement\(|usePersistentState\(['"]arrangement/u);
  });

  it('keeps the full original global dialog/callback tail byte-exact apart from formatting', () => {
    const tail = appSource.slice(
      appSource.indexOf('      <RemoveConfirm '),
      appSource.lastIndexOf('    </div>'),
    );
    expect(space(tail)).toBe(space(nativeDialogs));
  });

  it('retains Simple/practice routing, native input access and one original Quick/clear pair', () => {
    expect(appSource).toMatch(
      /mode === 'simple' \? <SimpleApp info=\{info\} \/> : <ProApp info=\{info\} \/>/u,
    );
    expect(proSource.match(/<PracticeShow\b/gu)).toHaveLength(1);
    expect(proSource.match(/<InputOnAudience\b/gu)).toHaveLength(1);
    expect(proSource.match(/<QuickBar\b/gu)).toHaveLength(1);
    expect(proSource.match(/<LayerBar\b/gu)).toHaveLength(1);
    expect(proSource).toContain('liveAccessory={liveAccessory}');
    expect(proSource).toContain('quickBar,');
  });
});

describe('the native conditional Quick bar shares the bottom host without a duplicate clear strip', () => {
  it('keeps global notices after the header in their own natural-height row', () => {
    const html = renderToStaticMarkup(
      createElement(ArrangementGrid, {
        arrangement: 'console',
        slots: { ...slots, alerts: 'Original global notices' },
      }),
    );
    expect(html).toContain('data-arrangement-alerts');
    expect(html).toContain('grid-template-rows:54px auto minmax(0, 1fr) 36px 42px');
    expect(html.split('Original global notices')).toHaveLength(2);
    expect(html.indexOf('data-arrangement-slot="top"')).toBeLessThan(html.indexOf('Original global notices'));
    expect(html.indexOf('Original global notices')).toBeLessThan(
      html.indexOf('data-arrangement-slot="left"'),
    );
  });

  it('leaves the approved empty row geometry untouched when no pins exist', () => {
    const html = renderToStaticMarkup(createElement(ArrangementGrid, { arrangement: 'console', slots }));
    expect(html).toContain('grid-template-rows:54px minmax(0, 1fr) 36px 42px');
    expect(html).not.toContain('data-arrangement-quick');
    expect(html.split('Native clear strip')).toHaveLength(2);
  });

  it('places the conditional native row before the clear strip, below the unscrolled popup anchor', () => {
    const html = renderToStaticMarkup(
      createElement(ArrangementGrid, {
        arrangement: 'console',
        slots: { ...slots, quickBar: 'Native pinned items' },
        onColumnResize: () => undefined,
      }),
    );
    expect(html).toContain('data-arrangement-quick');
    expect(html).toContain('grid-template-rows:54px minmax(0, 1fr) 36px auto');
    expect(html.indexOf('data-testid="pop-place"')).toBeLessThan(html.indexOf('Native pinned items'));
    expect(html.indexOf('Native pinned items')).toBeLessThan(html.indexOf('Native clear strip'));
    expect(html.split('Native pinned items')).toHaveLength(2);
    expect(html.split('Native clear strip')).toHaveLength(2);
    // CSS grid rows, rather than a stale fixed42px inset, keep both splitters out of the actual native bar height.
    const divider = /<div[^>]*data-arrangement-divider="list"[^>]*>/u.exec(html)?.[0];
    expect(divider).toContain('grid-row-start:2');
    expect(divider).toContain('grid-row-end:3');
  });
});
