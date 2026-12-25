import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LiveStanding } from '../live/live-standing';
import { TOOL_BY_ID } from '../live/live-tools';
import { drawerStopName, ToolDock } from './ToolDock';
import { createToolDockStore } from './tool-dock-store';
import type { ToolDockStore } from './tool-dock-store';

/*
 * While LIVE stands the tool drawer is the box that scrolls (overflow-y-auto). What it holds may have no stop of its
 * own (no tool open, the "Choose a tool" line alone, or a part with none), and a box that scrolls with nothing to focus
 * is one no key can reach: axe's scrollable-region-focusable, serious, which B's gate and A's trials met on the Mac at
 * 1024 × 645 in Pro Mode (time-bar.spec's check of the time bars). Measuring whether it scrolls and what it holds lost
 * a race on CI's Mac (three tries, alpha.27's a-drawerfocus), so standing it is always a Tab stop of its own, named by
 * the open tool or "No tool open", in the same render as the class that makes it scroll: the stop is in the markup
 * whenever the scrolling is. Not standing it does not scroll, and is no stop. Placeholder markup only.
 */

/** The opening tag of the element marked `data-testid="${id}"`. */
function tag(html: string, id: string): string {
  const at = html.indexOf(`data-testid="${id}"`);
  if (at < 0) return '';
  return html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1);
}

const drawer = (standing: boolean, controller: ToolDockStore = createToolDockStore()) => {
  const dock = createElement(ToolDock, {
    controller,
    modalBoundary: { hasModal: () => false, afterModalFocusReturn: () => () => undefined },
  });
  return tag(
    renderToStaticMarkup(createElement(LiveStanding.Provider, { value: standing }, dock)),
    'tool-drawer-scroll',
  );
};

describe('the tool drawer while LIVE stands', () => {
  it('is a named Tab stop in the same render as it scrolls, with no tool open', () => {
    const box = drawer(true);
    expect(box).toContain('overflow-y-auto');
    expect(box).toContain('tabindex="0"');
    expect(box).toContain('role="group"');
    expect(box).toContain('aria-label="No tool open"');
  });

  it('is a named Tab stop with a tool open too, by the tool’s name', () => {
    const controller = createToolDockStore();
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    controller.request('timers', 'rail', true);
    const box = drawer(true, controller);
    expect(box).toContain('overflow-y-auto');
    expect(box).toContain('tabindex="0"');
    expect(box).toContain('role="group"');
    expect(box).toContain(`aria-label="${TOOL_BY_ID.timers.name}"`);
    detach();
  });

  it('is no stop where it does not scroll (not standing)', () => {
    const box = drawer(false);
    expect(box).not.toContain('overflow-y-auto');
    expect(box).not.toContain('tabindex');
    expect(box).not.toContain('role=');
    expect(box).not.toContain('aria-label');
    expect([drawerStopName(true, null), drawerStopName(true, 'chat'), drawerStopName(false, 'chat')]).toEqual(
      ['No tool open', TOOL_BY_ID.chat.name, null],
    );
  });
});
