import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { endWindow, freshWindow } from '../../help/fresh-window';
import { createToolDockStore } from '../tools/tool-dock-store';
import type { ArrangementLiveToolsProps } from './columns/ArrangementLiveTools';
import { arrangementChoices } from './arrangement-grid';

/*
 * Every Tab stop of the arranged Pro window is in a landmark (a11y-keyboard.spec.ts; the alpha.29 local run's shard 3
 * found "No tool open" and the Wallpaper's two buttons in none): the open tool's place is a region named Live, as the
 * tools under LIVE were before the grid, beside the one Live complementary (ArrangementLive's); the Wallpaper's row and
 * its chooser are a region of their own.
 */

afterEach(endWindow);

async function draw(arrangement: ArrangementLiveToolsProps['arrangement'], open: boolean) {
  freshWindow('pro', false);
  Object.assign(window, { innerWidth: 1280 });
  const controller = createToolDockStore();
  const detach = controller.attach({
    hasModal: () => false,
    afterModalFocusReturn: () => () => undefined,
    beforeChange: () => undefined,
  });
  if (open) controller.request('messages', 'external');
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

/** The markup of the element that opens at `at` (its own tag's balanced close). */
function elementAt(html: string, at: number): string {
  const rest = html.slice(at);
  const tag = /^<([a-z]+)/u.exec(rest)?.[1] ?? '';
  const marks = [...rest.matchAll(new RegExp(`<${tag}\\b|</${tag}>`, 'gu'))];
  let depth = 0;
  for (const mark of marks) {
    depth += mark[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return rest.slice(0, mark.index + mark[0].length);
  }
  return rest;
}

describe('the arranged Pro window’s landmarks', () => {
  for (const { id } of arrangementChoices())
    for (const open of [false, true])
      it(`${id}, ${open ? 'Messages open' : 'no tool open'}: the open tool’s place is the region named Live`, async () => {
        const html = await draw(id, open);
        const at = html.indexOf('<section class="arrangement-tool-stack" aria-label="Live">');
        expect(at, 'the tool stack, a section named Live').toBeGreaterThanOrEqual(0);
        const stack = elementAt(html, at);
        expect(stack).toContain('data-testid="tool-drawer-scroll"');
        expect(stack).toContain(open ? 'aria-label="Messages"' : 'aria-label="No tool open"');
        // The one Live complementary is still ArrangementLive's, and the stack is not in it.
        expect(html.match(/<aside\b[^>]*aria-label="Live"/gu)).toHaveLength(1);
        expect(html.match(/aria-label="Live"/gu)).toHaveLength(2);
      });

  it('the Wallpaper’s row and its chooser are a region of their own', async () => {
    freshWindow('pro', false);
    const { ArrangementWallpapers } = await import('../../wallpapers/ArrangementWallpapers');
    const html = renderToStaticMarkup(
      createElement(ArrangementWallpapers, { platform: 'win32', run: () => undefined }),
    );
    expect(html).toMatch(/^<section aria-label="Wallpaper" class="arrangement-wallpaper-control"/u);
    const region = elementAt(html, 0);
    expect(region).toContain('data-testid="wallpaper-button"');
    expect(region).toContain('data-testid="wallpaper-choose"');
  });
});
