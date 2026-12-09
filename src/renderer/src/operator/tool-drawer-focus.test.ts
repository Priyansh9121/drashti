import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveStanding } from './live-standing';
import { ToolDock } from './ToolDock';
import { createToolDockStore } from './tool-dock-store';

/*
 * While LIVE stands the tool drawer scrolls on its own (overflow-y-auto). With nothing focusable in it (no tool open,
 * only the "Choose a tool" line) a box that scrolls is one no key can reach: axe's scrollable-region-focusable, serious,
 * which B's gate met on the Mac at 1024 × 645 in Pro Mode (time-bar.spec's check of the time bars). It takes the
 * keyboard, with a name, only while it scrolls (ui/scrolls.ts, as the chat's and the empty panels' boxes), never when
 * the dock is not standing, where it does not scroll, and never with a tool open: the tool's own stops (its header's
 * button first) reach it and scroll it, and a stop of its own was one Tab too many (focus-keeper.spec, A's trial5). A static render runs no effect, so whether it scrolls is
 * given here. Placeholder markup only.
 */

const given = vi.hoisted(() => ({ scrolls: false }));

vi.mock('../ui/scrolls', () => ({
  useScrolls: (): [(el: HTMLElement | null) => void, boolean] => [() => undefined, given.scrolls],
}));

afterEach(() => {
  given.scrolls = false;
});

/** The opening tag of the element marked `data-testid="${id}"`. */
function tag(html: string, id: string): string {
  const at = html.indexOf(`data-testid="${id}"`);
  if (at < 0) return '';
  return html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1);
}

const drawer = (standing: boolean, scrolls: boolean, controller = createToolDockStore()) => {
  given.scrolls = scrolls;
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
  it('takes the keyboard, with a name, while it scrolls (axe’s scrollable-region-focusable)', () => {
    const box = drawer(true, true);
    expect(box).toContain('overflow-y-auto');
    expect(box).toContain('tabindex="0"');
    expect(box).toContain('role="group"');
    expect(box).toContain('aria-label="No tool open"');
  });

  it('with a tool open is no stop of its own, even while it scrolls: the tool’s own stops reach it', () => {
    const controller = createToolDockStore();
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    controller.request('timers', 'rail', true);
    const box = drawer(true, true, controller);
    expect(box).toContain('overflow-y-auto');
    expect(box).not.toContain('tabindex');
    expect(box).not.toContain('role=');
    expect(box).not.toContain('aria-label');
    detach();
  });

  it('is not a stop for the keys while everything in it shows, nor where it does not scroll (not standing)', () => {
    for (const box of [drawer(true, false), drawer(false, true), drawer(false, false)]) {
      expect(box).not.toContain('tabindex');
      expect(box).not.toContain('role=');
      expect(box).not.toContain('aria-label');
    }
  });
});
