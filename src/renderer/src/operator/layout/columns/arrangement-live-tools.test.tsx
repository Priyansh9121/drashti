import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { endWindow, freshWindow } from '../../../help/fresh-window';
import { createToolDockStore } from '../../tools/tool-dock-store';
import { TOOL_IDS } from '../../tools/tool-dock-state';
import type { ArrangementLiveToolsProps } from './ArrangementLiveTools';

afterEach(endWindow);

async function draw(width = 1024) {
  freshWindow('pro', false);
  Object.assign(window, { innerWidth: width });
  const controller = createToolDockStore();
  const detach = controller.attach({
    hasModal: () => false,
    afterModalFocusReturn: () => () => undefined,
    beforeChange: () => undefined,
  });
  controller.request('messages', 'external');
  const { ArrangementLiveTools } = await import('./ArrangementLiveTools');
  const props: ArrangementLiveToolsProps = {
    platform: 'win32',
    run: () => undefined,
    onOpenScreens: () => undefined,
    onOpenSound: null,
    slots: { left: 'Owned list', middle: 'Owned slides', wallpaper: 'Owned Wallpaper', bar: 'Owned bottom' },
    renderTool: (id) => createElement('section', { 'data-owned-body': id }),
    dock: { controller, statuses: [] },
    columnSizes: { list: 270, live: 420 },
    onColumnResize: () => undefined,
  };
  try {
    return renderToStaticMarkup(createElement(ArrangementLiveTools, props));
  } finally {
    detach();
  }
}

describe('Header, LIVE and the tools on Console', () => {
  it('mounts one controller, toolbar, body inventory, notice place and desk', async () => {
    const html = await draw();
    expect(html).toContain('data-arrangement="console"');
    for (const name of ['tool-dock', 'app-header', 'notice-place', 'sound-desk', 'arrangement-live'])
      expect(html.match(new RegExp(`data-testid="${name}"`, 'gu')), name).toHaveLength(1);
    expect(html.match(/role="toolbar"/gu)).toHaveLength(1);
    for (const tool of TOOL_IDS) {
      expect(html.match(new RegExp(`data-testid="tool-rail-${tool}"`, 'gu')), tool).toHaveLength(1);
      expect(html.match(new RegExp(`data-tool-slot="${tool}"`, 'gu')), tool).toHaveLength(1);
    }
    expect(html).not.toContain('tool-rail-picture-in-picture');
    for (const body of ['Owned list', 'Owned slides', 'Owned Wallpaper', 'Owned bottom'])
      expect(html.split(body)).toHaveLength(2);
    expect(html).toContain('data-arrangement-resizable="true"');
    expect(html).toContain('data-resize-column="list"');
    expect(html).toContain('data-resize-column="live"');
  });

  it.each([1024, 1100, 1279, 1280, 1440, 1512])(
    'at %i px has every tool in the rail, none folded away, and native PiP in the top bar before Screens',
    async (width) => {
      const html = await draw(width);
      const at = html.indexOf('data-arrangement-tools="rail"');
      expect(at).toBeGreaterThan(0);
      expect(html.slice(html.lastIndexOf('data-arrangement-slot="', at), at)).toContain(
        'data-arrangement-slot="rail"',
      );
      for (const tool of TOOL_IDS)
        expect(html.indexOf(`data-testid="tool-rail-${tool}"`), tool).toBeGreaterThan(at);
      expect(html).not.toContain('data-testid="tool-more"');
      expect(html).not.toContain('role="menuitem"');
      const pip = html.indexOf('data-testid="open-pip"');
      expect(pip).toBeGreaterThan(html.indexOf('data-arrangement-slot="top"'));
      expect(pip).toBeLessThan(html.indexOf('data-testid="screens-summary"'));
      expect(pip).toBeLessThan(html.indexOf('data-arrangement-slot="left"'));
      expect(html.match(/data-testid="open-pip"/gu)).toHaveLength(1);
    },
  );

  it('keeps all top-bar parity controls, Calendar and the fixed transport outside the tool body', async () => {
    const html = await draw(1280);
    for (const name of [
      'open-stream',
      'open-network',
      'screens-summary',
      'switch-audience',
      'switch-stage',
      'simple-mode-switch',
      'today-calendar',
    ]) {
      expect(html.match(new RegExp(`data-testid="${name}"`, 'gu')), name).toHaveLength(1);
      expect(html.indexOf(`data-testid="${name}"`)).toBeLessThan(
        html.indexOf('data-arrangement-slot="left"'),
      );
    }
    expect(html.indexOf('data-testid="today-calendar"')).toBeLessThan(
      html.indexOf('data-testid="header-states"'),
    );
    expect(html.indexOf('data-testid="live-transport"')).toBeLessThan(
      html.indexOf('data-testid="tool-drawer-scroll"'),
    );
    expect(html).not.toContain('data-testid="header-more"');
  });
});
