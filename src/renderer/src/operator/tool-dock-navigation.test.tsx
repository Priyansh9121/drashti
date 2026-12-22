import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ToolDock } from './ToolDock';
import { createToolDockStore } from './tool-dock-store';
import type { ToolDockNavigationProps } from './tool-dock-navigation';
import { PRO_TOOL_IDS, type ToolId } from './tool-dock-state';

function draw(selected: ToolId | null) {
  const controller = createToolDockStore();
  const detach = controller.attach({
    hasModal: () => false,
    afterModalFocusReturn: () => () => undefined,
    beforeChange: () => undefined,
  });
  if (selected) controller.request(selected, 'rail', true);
  let navigation: ToolDockNavigationProps | undefined;
  const props = {
    controller,
    statuses: [],
    navigation: (next: ToolDockNavigationProps) => {
      navigation = next;
      return createElement('nav', { 'data-testid': 'external-navigation' });
    },
    renderTool: (id: ToolId) => createElement('section', { 'data-body': id }, id),
  };
  const html = renderToStaticMarkup(createElement(ToolDock, props));
  return { html, navigation, controller, detach };
}

describe('arranged ToolDock navigation', () => {
  it('retains a dedicated notice place outside the independently scrolling tool body', () => {
    const { html, detach } = draw(null);
    try {
      expect(html).toContain('data-testid="notice-place"');
      expect(html.indexOf('data-testid="notice-place"')).toBeGreaterThan(
        html.indexOf('data-testid="tool-drawer-scroll"'),
      );
    } finally {
      detach();
    }
  });
  it('supplies the existing eligibility and selection to one external navigation, retaining every tool slot', () => {
    const { html, navigation, detach } = draw('messages');
    try {
      expect(navigation, 'the arranged navigation renderer was called').toBeDefined();
      expect(navigation?.eligible).toEqual(PRO_TOOL_IDS);
      expect(navigation?.selected).toBe('messages');
      expect(html.match(/data-testid="external-navigation"/gu)).toHaveLength(1);
      expect(html).not.toContain('data-testid="tool-rail-audio"');
      expect(html.indexOf('data-testid="external-navigation"')).toBeLessThan(
        html.indexOf('data-testid="tool-drawer-scroll"'),
      );
      for (const id of PRO_TOOL_IDS) {
        expect(html, `preserved ${id} disclosure root`).toContain(`data-tool-slot="${id}"`);
        expect(html.match(new RegExp(`data-body="${id}"`, 'gu')), id).toHaveLength(1);
      }
    } finally {
      detach();
    }
  });

  it('runs external tool selection through the same controller, including toggle-close and roving focus', () => {
    const { navigation, controller, detach } = draw(null);
    try {
      expect(navigation, 'the existing callbacks are exposed').toBeDefined();
      navigation?.onFocusTool('timers');
      expect(controller.getSnapshot().state.roving.pro).toBe('timers');
      navigation?.onSelect('messages');
      expect(controller.getSnapshot().state.selected.pro).toBe('messages');
      navigation?.onSelect('messages');
      expect(controller.getSnapshot().state.selected.pro).toBeNull();
      expect(navigation?.bodyId('messages')).toMatch(/messages$/u);
    } finally {
      detach();
    }
  });

  // alpha.31 (the owner's approved picture, 22 Dec 2026): what is on the screens, where "Choose a tool." was.
  it('retains an accessible empty panel host, telling what is on the screens, without mounting a second toolbar', () => {
    const { html, detach } = draw(null);
    try {
      expect(html).toContain('aria-label="No tool open"');
      expect(html).toContain('tabindex="0"');
      expect(html).not.toContain('role="toolbar"');
      expect(html).not.toContain('Choose a tool');
      // The same six rows whatever is up, so nothing moves as a layer comes or goes; its state in words, not a dot alone.
      const list = html.slice(html.indexOf('data-testid="on-screen-list"'));
      const rows = [...list.matchAll(/<li\b.*?<\/li>/gu)].map(([row]) =>
        row.split(/<[^>]*>/u).filter(Boolean),
      );
      expect(rows).toEqual(
        ['Slide', 'Background', 'Picture in Picture', 'Lower thirds', 'Messages', 'Audio'].map((name) => [
          name,
          'Off',
        ]),
      );
      expect(list).toMatch(/<(h[1-6]|p)\b[^>]*data-section-title[^>]*>On screen</u);
    } finally {
      detach();
    }
  });

  it('gives the place to the open tool alone', () => {
    const { html, detach } = draw('messages');
    try {
      expect(html).not.toContain('data-testid="on-screen-list"');
    } finally {
      detach();
    }
  });
});
