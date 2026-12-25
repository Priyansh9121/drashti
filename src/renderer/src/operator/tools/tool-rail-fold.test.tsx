import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { endWindow, freshWindow } from '../../help/fresh-window';
import { createToolDockStore } from './tool-dock-store';
import type { ArrangementLiveToolsProps } from '../layout/columns/ArrangementLiveTools';

afterEach(endWindow);

/*
 * Where the top bar folds QR code, MIDI and OSC into More (the lead's More-tools ruling, 15 Dec 2026): BUILD-SPEC §2
 * folds them at 1024 px, and colours/e RENDER-PLAN keeps all eleven chips at the 1280 target, so they fold only below
 * 1280. The retained Slides-first geometry exercises top-bar folding; approved Console now uses a side rail.
 */
async function draw(width: number, arrangement: ArrangementLiveToolsProps['arrangement'] = 'slides-first') {
  freshWindow('pro', false);
  Object.assign(window, { innerWidth: width });
  const controller = createToolDockStore();
  const detach = controller.attach({
    hasModal: () => false,
    afterModalFocusReturn: () => () => undefined,
    beforeChange: () => undefined,
  });
  const { ArrangementLiveTools } = await import('../layout/columns/ArrangementLiveTools');
  const props: ArrangementLiveToolsProps = {
    arrangement,
    platform: 'win32',
    run: () => undefined,
    onOpenScreens: () => undefined,
    onOpenSound: null,
    slots: { left: 'Owned list', middle: 'Owned slides', wallpaper: 'Owned Wallpaper', bar: 'Owned bottom' },
    renderTool: (id) => createElement('section', { 'data-owned-body': id }),
    dock: { controller, statuses: [] },
  };
  try {
    return renderToStaticMarkup(createElement(ArrangementLiveTools, props));
  } finally {
    detach();
  }
}

const FOLDED = ['qr-code', 'midi', 'osc'] as const;

/** A tool's own button, as drawn: in the toolbar, or a menu item in More's menu. */
const trigger = (html: string, id: string) =>
  new RegExp(`<button[^>]*data-testid="tool-rail-${id}"[^>]*>`, 'u').exec(html)?.[0] ?? '';

describe('the top bar folds QR code, MIDI and OSC into More only below 1280 px', () => {
  it.each([1280, 1440, 1512])('at %i px all three are in the toolbar and there is no More', async (width) => {
    const html = await draw(width);
    expect(html).toContain('data-arrangement-tools="topbar"');
    expect(html).not.toContain('data-testid="tool-more"');
    expect(html).not.toContain('data-testid="tool-more-menu"');
    for (const id of FOLDED) {
      expect(trigger(html, id), id).not.toBe('');
      expect(trigger(html, id), id).not.toContain('role="menuitem"');
    }
  });

  it.each([1024, 1100, 1279])('at %i px all three fold into More', async (width) => {
    const html = await draw(width);
    expect(html).toContain('data-testid="tool-more"');
    for (const id of FOLDED) expect(trigger(html, id), id).toContain('role="menuitem"');
  });
});

describe('approved Console rail retains the folded tools at every supported width', () => {
  it.each([1024, 1100, 1279, 1280, 1440, 1512])(
    'at %i px the side rail exposes all tools without More',
    async (width) => {
      const html = await draw(width, 'console');
      expect(html).toContain('data-arrangement-tools="rail"');
      expect(html).not.toContain('data-testid="tool-more"');
      for (const id of FOLDED) {
        expect(trigger(html, id), id).not.toBe('');
        expect(trigger(html, id), id).not.toContain('role="menuitem"');
      }
    },
  );
});
