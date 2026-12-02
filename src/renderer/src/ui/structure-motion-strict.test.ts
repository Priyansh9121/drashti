import type { EffectCallback } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSheetMotion } from './structure-motion';

const clock = vi.hoisted(() => ({ sinceShow: 5000 }));
vi.mock('../engine/show-changed', () => ({ sinceShowChanged: () => clock.sinceShow }));
// useSheetMotion's hooks as one mount runs them: its refs kept between runs of its effects, which are collected in order.
const hooks = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  at: 0,
  effects: [] as EffectCallback[],
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRef: (initial: unknown) => (hooks.refs[hooks.at++] ??= { current: initial }),
  useState: (initial: unknown) => [
    typeof initial === 'function' ? (initial as () => unknown)() : initial,
    vi.fn(),
  ],
  useLayoutEffect: (effect: EffectCallback) => {
    hooks.effects.push(effect);
  },
}));
// The exit copy as leave() makes it: one inert host, last in <body>.
vi.mock('./motion', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  leave: () => {
    const host = document.createElement('div');
    host.dataset['leavingHost'] = 'sheet';
    document.body.append(host);
  },
}));

class Box {
  dataset: Record<string, string> = {};
  isConnected = true;
  parent: Box | null = null;
  children: Box[] = [];
  get lastElementChild(): Box | null {
    return this.children.at(-1) ?? null;
  }
  append(child: Box) {
    this.children.push(child);
    child.parent = this;
  }
  remove() {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
    this.isConnected = false;
  }
  closest(): null {
    return null;
  }
  querySelector(): null {
    return null;
  }
  getBoundingClientRect() {
    return { top: 48, left: 4, right: 364, bottom: 611, width: 360, height: 563 };
  }
}

let body: Box;

beforeEach(() => {
  body = new Box();
  hooks.refs = [];
  hooks.effects = [];
  vi.stubGlobal('document', {
    documentElement: { dataset: { interfaceMotion: 'lively', chip: 'yes', opened: '' } },
    body,
    createElement: () => new Box(),
  });
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('innerHeight', 900);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('getComputedStyle', () => ({
    backgroundColor: 'rgb(20, 20, 24)',
    getPropertyValue: () => '180ms',
  }));
});
afterEach(() => vi.unstubAllGlobals());

// One render of the Library sheet, which uses it.
const SheetRender = () => {
  useSheetMotion(false);
};

/** The Library sheet drawn: its element in useSheetMotion's ref, and the effect that plays its exit as it goes. */
function open() {
  hooks.at = 0;
  SheetRender();
  const [ref] = hooks.refs;
  // [0] is its arrival (not under test); [1] plays its exit.
  const exit = hooks.effects[1];
  if (!ref || !exit) throw new Error('useSheetMotion has no element ref or no exit effect');
  ref.current = new Box();
  // As React runs it: the effect, and what it returns later (its cleanup).
  return () => {
    const cleanup = exit();
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  };
}
const leaving = () => body.children.filter((child) => child.dataset['leavingHost'] !== undefined);

it('plays the Library’s exit once as it closes', () => {
  const exit = open();
  const close = exit();
  expect(leaving()).toEqual([]);
  close();
  expect(leaving()).toHaveLength(1);
});

// Review N7 of s60-motion: in development, StrictMode (operator/main.tsx) runs every layout effect's cleanup and the
// effect again as a component first mounts. The rehearsal's cleanup made a real exit copy over the open Library.
it('leaves no exit copy behind from StrictMode’s rehearsal as the Library opens', () => {
  const exit = open();
  const rehearsed = exit();
  rehearsed();
  const close = exit();
  expect(leaving()).toEqual([]);
  close();
  expect(leaving()).toHaveLength(1);
});
