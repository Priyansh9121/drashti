import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ToolDock } from './ToolDock';
import type { ToolDockLayoutParts } from './tool-dock-layout';
import { createToolDockStore } from './tool-dock-store';
import { PRO_TOOL_IDS } from './tool-dock-state';
import { ToolRail } from './ToolRail';

describe('one canonical dock inside an arrangement layout', () => {
  it('supplies the same controller navigation and independently placed body/notices once', () => {
    const controller = createToolDockStore();
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    controller.request('messages', 'external');
    let parts: ToolDockLayoutParts | undefined;
    const html = renderToStaticMarkup(
      createElement(ToolDock, {
        controller,
        statuses: [],
        layout: (value: ToolDockLayoutParts) => {
          parts = value;
          return createElement(
            'main',
            { 'data-testid': 'arranged-parts' },
            createElement(ToolRail, { ...value.navigation, placement: 'rail' }),
            value.body,
            value.notices,
          );
        },
        renderTool: (id) => createElement('section', { 'data-owned-body': id }),
      }),
    );
    try {
      expect(parts).toBeDefined();
      expect(parts?.navigation.selected).toBe('messages');
      expect(html).toContain('data-testid="arranged-parts"');
      expect(html.match(/role="toolbar"/gu)).toHaveLength(1);
      expect(html.match(/data-testid="tool-drawer-scroll"/gu)).toHaveLength(1);
      expect(html.match(/data-testid="notice-place"/gu)).toHaveLength(1);
      for (const id of PRO_TOOL_IDS) {
        expect(html.match(new RegExp(`data-tool-slot="${id}"`, 'gu'))).toHaveLength(1);
        expect(html.match(new RegExp(`data-owned-body="${id}"`, 'gu'))).toHaveLength(1);
      }
      parts?.navigation.onSelect('timers');
      expect(controller.getSnapshot().state.selected.pro).toBe('timers');
      parts?.navigation.onSelect('timers');
      expect(controller.getSnapshot().state.selected.pro).toBeNull();
    } finally {
      detach();
    }
  });
});
