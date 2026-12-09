import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keysWhileScrolls, watchKeysWhileScrolls } from '../ui/scrolls';
import type * as ScrollsModule from '../ui/scrolls';
import { LiveStanding } from './live-standing';
import { drawerStopName, ToolDock } from './ToolDock';
import { createToolDockStore } from './tool-dock-store';

/*
 * While LIVE stands the tool drawer scrolls on its own (overflow-y-auto). With no tool open only the "Choose a tool"
 * line is in it, nothing focusable, and a box that scrolls with nothing to focus is one no key can reach: axe's
 * scrollable-region-focusable, serious, which B's gate met on the Mac at 1024 × 645 in Pro Mode (time-bar.spec's check
 * of the time bars). Then, and only while it scrolls, it is a Tab stop of its own, named. Never with a tool open: the
 * tool's own stops (its header's button first) reach it and scroll it, and a stop of its own was one Tab too many
 * (focus-keeper.spec, A's trial5). And never a render later: A's trial5 on a slow Mac had the stop come from React
 * state after a ResizeObserver, and axe found it scrolling with no stop yet. So it is written on the element itself,
 * from inside the observers' own callbacks and after every commit. Stand-in elements and observers only.
 */

const given = vi.hoisted(() => ({ names: [] as (string | null)[] }));

vi.mock('../ui/scrolls', async (original) => ({
  ...(await original<typeof ScrollsModule>()),
  useKeysWhileScrolls: (name: string | null) => {
    given.names.push(name);
    return () => undefined;
  },
}));

afterEach(() => {
  given.names = [];
});

/** A stand-in box: its heights, its attributes, its children. */
function box(scrollHeight: number, clientHeight: number) {
  const attrs = new Map<string, string>();
  return {
    scrollHeight,
    clientHeight,
    children: [{ child: 1 }, { child: 2 }] as unknown as HTMLCollection,
    attrs,
    getAttribute: (name: string) => attrs.get(name) ?? null,
    setAttribute: (name: string, value: string) => void attrs.set(name, value),
    removeAttribute: (name: string) => void attrs.delete(name),
  };
}

const STOP = { tabindex: '0', role: 'group', 'aria-label': 'No tool open' };

describe('a box that scrolls with nothing to focus (keysWhileScrolls)', () => {
  it('is a named Tab stop while it scrolls, and none while all of it shows or no stop is wanted', () => {
    const el = box(120, 40);
    keysWhileScrolls(el, 'No tool open');
    expect(Object.fromEntries(el.attrs)).toEqual(STOP);
    el.scrollHeight = 40;
    keysWhileScrolls(el, 'No tool open');
    expect(el.attrs.size).toBe(0);
    el.scrollHeight = 120;
    keysWhileScrolls(el, null);
    expect(el.attrs.size).toBe(0);
  });

  it('is written from inside the observers’ own callbacks, at once: no render between a resize and the stop', () => {
    const el = box(30, 40);
    const made: {
      sizes?: () => void;
      content?: (records?: readonly { target: unknown }[]) => void;
      observed: unknown[];
    } = { observed: [] };
    let name: string | null = 'No tool open';
    const stop = watchKeysWhileScrolls(el, () => name, {
      sizes: (check) => {
        made.sizes = check;
        return {
          observe: (target) => void made.observed.push(target),
          disconnect: () => (made.observed = []),
        };
      },
      content: (changed) => {
        made.content = changed as (records?: readonly { target: unknown }[]) => void;
        return { observe: () => undefined, disconnect: () => undefined };
      },
    });
    // It and each child are watched for size, and it is checked at once (all of it shows: no stop).
    expect(made.observed).toHaveLength(3);
    expect(el.attrs.size).toBe(0);
    // The room shrinks (the time bars arrive): the resize callback itself gives the stop.
    el.clientHeight = 12;
    made.sizes?.();
    expect(Object.fromEntries(el.attrs)).toEqual(STOP);
    // A tool opens (no stop wanted) and its slot arrives: the content callback itself takes the stop away, and the
    // new child is watched for size too.
    name = null;
    (el.children as unknown as unknown[]).push({ child: 3 });
    made.content?.([{ target: el }]);
    expect(el.attrs.size).toBe(0);
    expect(made.observed).toHaveLength(4);
    // Deeper changes are checked, not re-watched.
    name = 'No tool open';
    made.content?.([{ target: { deeper: true } }]);
    expect(Object.fromEntries(el.attrs)).toEqual(STOP);
    expect(made.observed).toHaveLength(4);
    stop();
  });
});

describe('the tool drawer while LIVE stands (ToolDock)', () => {
  const draw = (standing: boolean, controller = createToolDockStore()) => {
    const dock = createElement(ToolDock, {
      controller,
      modalBoundary: { hasModal: () => false, afterModalFocusReturn: () => () => undefined },
    });
    renderToStaticMarkup(createElement(LiveStanding.Provider, { value: standing }, dock));
    return given.names.at(-1);
  };

  it('wants its own stop, named, only while it stands with no tool open', () => {
    expect(draw(true)).toBe('No tool open');
    expect(draw(false)).toBeNull();
    const controller = createToolDockStore();
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    controller.request('timers', 'rail', true);
    expect(draw(true, controller)).toBeNull();
    detach();
    expect([drawerStopName(true, null), drawerStopName(true, 'chat'), drawerStopName(false, null)]).toEqual([
      'No tool open',
      null,
      null,
    ]);
  });
});
