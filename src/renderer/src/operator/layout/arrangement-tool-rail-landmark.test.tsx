import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { endWindow, freshWindow } from '../../help/fresh-window';
import { createToolDockStore } from '../tools/tool-dock-store';
import type { ArrangementLiveToolsProps } from './columns/ArrangementLiveTools';
import { arrangementChoices, arrangementGrid } from './arrangement-grid';

/*
 * The tool rail's one Tab stop is in a landmark wherever an arrangement puts it (a11y-keyboard.spec.ts: every stop in a
 * landmark; the lead's batch 2). In the top bar it is in the header. In a rail of its own, and above LIVE in the grid,
 * it is a region named Tools, as its toolbar is (ArrangementTools.tsx).
 */

afterEach(endWindow);

async function draw(arrangement: ArrangementLiveToolsProps['arrangement']) {
  freshWindow('pro', false);
  Object.assign(window, { innerWidth: 1280 });
  const controller = createToolDockStore();
  const detach = controller.attach({
    hasModal: () => false,
    afterModalFocusReturn: () => () => undefined,
    beforeChange: () => undefined,
  });
  const { ArrangementLiveTools } = await import('./columns/ArrangementLiveTools');
  try {
    return renderToStaticMarkup(
      createElement(ArrangementLiveTools, {
        arrangement,
        platform: 'win32',
        run: () => undefined,
        onOpenScreens: () => undefined,
        onOpenSound: null,
        slots: {
          left: 'Owned list',
          middle: 'Owned slides',
          wallpaper: 'Owned Wallpaper',
          bar: 'Owned bottom',
        },
        renderTool: (id) => createElement('section', { 'data-owned-body': id }),
        day: 'Sabha · 15 Dec 2026',
        dock: { controller, statuses: [] },
      }),
    );
  } finally {
    detach();
  }
}

const LANDMARK =
  /^<(header|nav|main|aside|footer|section(?=[^>]*\baria-label=)|[a-z]+(?=[^>]*\brole="dialog"))\b/u;

/** The landmark an element at `at` is in, as a11y-keyboard.spec.ts reads it: its label, or its tag; 'none' outside. */
function landmarkOf(html: string, at: number): string {
  const open: { tag: string; start: number }[] = [];
  for (const mark of html.slice(0, at).matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]*?(\/?)>/gu)) {
    const tag = mark[1] ?? '';
    if (mark[0].startsWith('</')) {
      const last = open.map((o) => o.tag).lastIndexOf(tag);
      if (last >= 0) open.splice(last);
    } else if (mark[2] !== '/' && !/^(?:img|input|br|hr|meta|link|source|col|wbr)$/u.test(tag))
      open.push({ tag, start: mark.index });
  }
  for (const { start } of open.reverse()) {
    const element = /^<[^>]*>/u.exec(html.slice(start))?.[0] ?? '';
    const kind = LANDMARK.exec(element)?.[1];
    if (kind !== undefined)
      return /\baria-label="([^"]*)"/u.exec(element)?.[1] ?? /^<([a-z]+)/u.exec(element)?.[1] ?? '';
  }
  return 'none';
}

describe('the tool rail’s landmark in every arrangement', () => {
  for (const { id } of arrangementChoices())
    it(`${id}: the toolbar is in the header, or in its own region named Tools`, async () => {
      const html = await draw(id);
      const placement = arrangementGrid(id, 1280).tools;
      const toolbar = html.indexOf('role="toolbar" aria-label="Tools"');
      expect(toolbar, 'the one toolbar').toBeGreaterThanOrEqual(0);
      expect(html.match(/role="toolbar" aria-label="Tools"/gu)).toHaveLength(1);
      const at = html.lastIndexOf('<', toolbar);
      expect(landmarkOf(html, at)).toBe(placement === 'topbar' ? 'header' : 'Tools');
      if (placement !== 'topbar')
        expect(html).toContain(`<section aria-label="Tools" data-arrangement-tools="${placement}"`);
    });

  it('covers a rail and a grid arrangement (so the region is drawn somewhere)', () => {
    const placements = new Set(arrangementChoices().map(({ id }) => arrangementGrid(id, 1280).tools));
    expect([...placements].sort()).toEqual(['grid', 'rail', 'topbar']);
  });
});
