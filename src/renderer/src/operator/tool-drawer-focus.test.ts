import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdsTabStop, keysWhileScrolls, watchKeysWhileScrolls } from '../ui/scrolls';
import type * as ScrollsModule from '../ui/scrolls';
import { LiveStanding } from './live-standing';
import { TOOL_BY_ID } from './live-tools';
import { drawerStopName, ToolDock } from './ToolDock';
import { createToolDockStore } from './tool-dock-store';

/*
 * While LIVE stands the tool drawer scrolls on its own (overflow-y-auto). A box that scrolls holding nothing that takes
 * focus is one no key can reach: axe's scrollable-region-focusable, serious. B's gate met it on the Mac at 1024 × 645 in
 * Pro Mode (time-bar.spec's check of the time bars) with no tool open, the "Choose a tool" line alone in it, and A's
 * run 223 met it there every time once the stop was kept to no tool open (669bcf241): what that drawer held had no stop
 * either. So the rule is axe's own: while it scrolls and holds nothing that takes focus, it is a Tab stop of its own,
 * named; while what it holds has stops (an open tool's header button and the rest), those reach it and scroll it, and a
 * stop of its own was one Tab too many (focus-keeper.spec, A's trial5). Never a render later: A's trial5 on a slow Mac
 * had the stop come from React state after a ResizeObserver, and axe found it scrolling with no stop yet. So it is
 * written on the element itself, from inside the observers' own callbacks and after every commit. Stand-in elements
 * and observers only.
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
  vi.unstubAllGlobals();
});

/** A stand-in box: its heights, its attributes, its children, and whether it holds a stop. */
function box(scrollHeight: number, clientHeight: number) {
  const attrs = new Map<string, string>();
  return {
    scrollHeight,
    clientHeight,
    holdsStop: false,
    children: [{ child: 1 }, { child: 2 }] as unknown as HTMLCollection,
    attrs,
    getAttribute: (name: string) => attrs.get(name) ?? null,
    setAttribute: (name: string, value: string) => void attrs.set(name, value),
    removeAttribute: (name: string) => void attrs.delete(name),
  };
}
type Box = ReturnType<typeof box>;
const holds = (el: unknown) => (el as Box).holdsStop;

const STOP = { tabindex: '0', role: 'group', 'aria-label': 'No tool open' };

describe('a box that scrolls (keysWhileScrolls, axe’s scrollable-region-focusable)', () => {
  it('is a named Tab stop while it scrolls holding nothing that takes focus, and none otherwise', () => {
    const el = box(120, 40);
    keysWhileScrolls(el, 'No tool open', holds);
    expect(Object.fromEntries(el.attrs)).toEqual(STOP);
    // What it holds takes focus (a tool's header button): those reach it, no stop of its own.
    el.holdsStop = true;
    keysWhileScrolls(el, 'No tool open', holds);
    expect(el.attrs.size).toBe(0);
    // A tool open whose part holds no stop: the stop, by the tool's name.
    el.holdsStop = false;
    keysWhileScrolls(el, 'Audio', holds);
    expect(Object.fromEntries(el.attrs)).toEqual({ ...STOP, 'aria-label': 'Audio' });
    // All of it shows, or no stop wanted (not standing): none.
    el.scrollHeight = 40;
    keysWhileScrolls(el, 'No tool open', holds);
    expect(el.attrs.size).toBe(0);
    el.scrollHeight = 120;
    keysWhileScrolls(el, null, holds);
    expect(el.attrs.size).toBe(0);
  });

  it('looks inside for a stop as axe does: drawn, enabled, not hidden or inert, scrolled out of view or not', () => {
    const inner = (stop: { tabIndex?: number; disabled?: boolean; hidden?: boolean; drawn?: boolean }) => ({
      tabIndex: stop.tabIndex ?? 0,
      matches: () => stop.disabled === true,
      closest: () => (stop.hidden === true ? {} : null),
      getClientRects: () => (stop.drawn === false ? [] : [{}]),
    });
    vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }));
    const holding = (list: ReturnType<typeof inner>[]) =>
      holdsTabStop({ querySelectorAll: () => list } as unknown as Element);
    expect(
      holding([
        inner({ disabled: true }),
        inner({ hidden: true }),
        inner({ drawn: false }),
        inner({ tabIndex: -1 }),
      ]),
    ).toBe(false);
    expect(holding([inner({ disabled: true }), inner({})])).toBe(true);
  });

  it('is written from inside the observers’ own callbacks, at once: no render between a change and the stop', () => {
    const el = box(30, 40);
    const made: {
      sizes?: () => void;
      content?: (records?: readonly { target: unknown; type: string }[]) => void;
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
        made.content = changed as (records?: readonly { target: unknown; type: string }[]) => void;
        return { observe: () => undefined, disconnect: () => undefined };
      },
      holds,
    });
    // It and each child are watched for size, and it is checked at once (all of it shows: no stop).
    expect(made.observed).toHaveLength(3);
    expect(el.attrs.size).toBe(0);
    // The room shrinks (the time bars arrive): the resize callback itself gives the stop.
    el.clientHeight = 12;
    made.sizes?.();
    expect(Object.fromEntries(el.attrs)).toEqual(STOP);
    // A tool opens and its slot arrives with a button: the content callback itself takes the stop away, and the new
    // child is watched for size too.
    name = 'Audio';
    el.holdsStop = true;
    (el.children as unknown as unknown[]).push({ child: 3 });
    made.content?.([{ target: el, type: 'childList' }]);
    expect(el.attrs.size).toBe(0);
    expect(made.observed).toHaveLength(4);
    // Deeper, its button turns disabled: checked (the stop, by the tool's name), not re-watched.
    el.holdsStop = false;
    made.content?.([{ target: { deeper: true }, type: 'attributes' }]);
    expect(Object.fromEntries(el.attrs)).toEqual({ ...STOP, 'aria-label': 'Audio' });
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

  it('asks for its own stop while it stands, named by the tool open in it or "No tool open"; not standing, none', () => {
    expect(draw(true)).toBe('No tool open');
    expect(draw(false)).toBeNull();
    const controller = createToolDockStore();
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    controller.request('timers', 'rail', true);
    expect(draw(true, controller)).toBe(TOOL_BY_ID.timers.name);
    expect(draw(false, controller)).toBeNull();
    detach();
    expect([drawerStopName(true, null), drawerStopName(true, 'chat'), drawerStopName(false, 'chat')]).toEqual(
      ['No tool open', TOOL_BY_ID.chat.name, null],
    );
  });
});
