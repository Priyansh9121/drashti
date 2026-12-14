import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS, type ArrangementId } from '../../../shared/appearance/arrangements';
import { endWindow, freshWindow } from '../help/fresh-window';
import { createToolDockStore } from './tool-dock-store';
import { PRO_TOOL_IDS } from './tool-dock-state';
import type { ArrangementLiveToolsProps } from './ArrangementLiveTools';
import { arrangementChoices } from './arrangement-grid';

afterEach(endWindow);

async function draw(arrangement: ArrangementId, width = 1024) {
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
    arrangement,
    platform: 'win32',
    run: () => undefined,
    onOpenScreens: () => undefined,
    onOpenSound: null,
    slots: { left: 'Owned list', middle: 'Owned slides', wallpaper: 'Owned Wallpaper', bar: 'Owned bottom' },
    renderTool: (id) => createElement('section', { 'data-owned-body': id }),
    day: 'Sabha · 14 Dec 2026',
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

const placement = (id: ArrangementId) =>
  id === 'night' || id === 'studio' ? 'rail' : id === 'daylight' ? 'grid' : 'topbar';

// Physical build registrations include I–P; the runtime setting type remains source4-owned until its next API.
function physicalChoice(id: string) {
  return arrangementChoices().find((choice) => choice.id === id);
}

describe('Header and live tools on the actual all-eight grid', () => {
  it.each(ARRANGEMENT_IDS)(
    '%s: mounts one controller, toolbar, body inventory, notice place and desk',
    async (id) => {
      const html = await draw(id);
      expect(html).toContain(`data-arrangement="${id}"`);
      for (const name of ['tool-dock', 'app-header', 'notice-place', 'sound-desk', 'arrangement-live']) {
        expect(html.match(new RegExp(`data-testid="${name}"`, 'gu')), name).toHaveLength(1);
      }
      expect(html.match(/role="toolbar"/gu)).toHaveLength(1);
      for (const tool of PRO_TOOL_IDS) {
        expect(html.match(new RegExp(`data-testid="tool-rail-${tool}"`, 'gu')), tool).toHaveLength(1);
        expect(html.match(new RegExp(`data-tool-slot="${tool}"`, 'gu')), tool).toHaveLength(1);
      }
      expect(html).not.toContain('tool-rail-picture-in-picture');
      for (const body of ['Owned list', 'Owned slides', 'Owned Wallpaper', 'Owned bottom'])
        expect(html.split(body)).toHaveLength(2);
      expect(html).toContain('data-arrangement-resizable="true"');
      expect(html).toContain('data-resize-column="list"');
      expect(html).toContain('data-resize-column="live"');
    },
  );

  it.each(ARRANGEMENT_IDS)(
    '%s: places the single canonical toolbar and native PiP in the approved homes',
    async (id) => {
      const html = await draw(id);
      const where = placement(id);
      expect(html).toContain(`data-arrangement-tools="${where}"`);
      const at = html.indexOf(`data-arrangement-tools="${where}"`);
      const host = html.lastIndexOf('data-arrangement-slot="', at);
      expect(html.slice(host, host + 50)).toContain(
        `data-arrangement-slot="${where === 'topbar' ? 'top' : where === 'rail' ? 'rail' : 'live'}"`,
      );
      const pip = html.indexOf('data-testid="open-pip"');
      expect(pip).toBeGreaterThan(html.indexOf('data-arrangement-slot="top"'));
      expect(pip).toBeLessThan(html.indexOf('data-arrangement-slot="left"'));
      expect(html.match(/data-testid="open-pip"/gu)).toHaveLength(1);
      if (where !== 'topbar') expect(pip).toBeLessThan(html.indexOf('data-testid="screens-summary"'));
    },
  );

  it.each(ARRANGEMENT_IDS)(
    '%s: keeps all top-bar parity controls, Calendar and the fixed transport outside the tool body',
    async (id) => {
      const html = await draw(id, 1280);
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
      expect(html.indexOf('data-testid="live-warnings"')).toBeLessThan(
        html.indexOf('data-testid="live-transport"'),
      );
      expect(html.indexOf('data-testid="live-transport"')).toBeLessThan(
        html.indexOf('data-testid="tool-drawer-scroll"'),
      );
      expect(html).not.toContain('data-testid="header-more"');
      expect(html).toContain(
        `data-live-presentation="${id === 'studio' ? 'studio' : id === 'big-live' ? 'big' : id === 'slides-first' ? 'compact' : 'column'}"`,
      );
    },
  );
});

it('places Daylight’s tool grid above the Live monitor, as the approved C photo shows', async () => {
  const html = await draw('daylight');
  expect(html.indexOf('data-arrangement-tools="grid"')).toBeLessThan(
    html.indexOf('data-testid="arrangement-live"'),
  );
  expect(html.indexOf('data-testid="arrangement-live"')).toBeLessThan(
    html.indexOf('data-testid="tool-drawer-scroll"'),
  );
});

describe('approved I–P purposes use the same native LIVE and tool composition', () => {
  for (const [id, tools, live] of [
    ['companion-desk', 'rail', 'compact'],
    ['reading-desk', 'grid', 'compact'],
    ['media-workbench', 'topbar', 'column'],
    ['laptop-deck', 'topbar', 'compact'],
    ['lyrics-desk', 'rail', 'compact'],
    ['video-watch', 'rail', 'big'],
    ['stage-cues', 'rail', 'column'],
    ['room-to-read', 'rail', 'column'],
  ] as const) {
    it(`${id}: retains one toolbar and original body, with the purpose’s monitor presentation`, async () => {
      const selected = physicalChoice(id);
      expect(selected).toBeDefined();
      if (!selected) throw new Error('The approved physical arrangement is missing.');
      const html = await draw(selected.id);
      expect(html).toContain(`data-arrangement-tools="${tools}"`);
      expect(html).toContain(`data-live-presentation="${live}"`);
      expect(html.match(/role="toolbar"/gu)).toHaveLength(1);
      expect(html.match(/data-testid="arrangement-live"/gu)).toHaveLength(1);
      expect(html.match(/data-testid="sound-desk"/gu)).toHaveLength(1);
      expect(html.split('Owned slides')).toHaveLength(2);
    });
  }
});
