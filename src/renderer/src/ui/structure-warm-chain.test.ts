import type { EffectCallback, ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StructuralWarmUp } from './structure-warm-up';

/*
 * The structural warm-up's window tiles follow their host's size (T18, the lead's ruling A; review S5 of s60-motion).
 * The host's own size is heard by StructuralDrawing's ResizeObserver, which places the grid by the grid's style. The
 * grid holds the Picture whose canvas is every window tile's source, and a tile hears each ancestor's style
 * (followPlace; structure-warm-up.test.ts). So a host that changes size moves the tiles with it. This runs
 * StructuralDrawing's layout effect in Node, its hooks as one mount runs them, the DOM a stand-in. Placeholder sizes.
 */

const hooks = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  at: 0,
  effects: [] as EffectCallback[],
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRef: (initial: unknown) => (hooks.refs[hooks.at++] ??= { current: initial }),
  useLayoutEffect: (effect: EffectCallback) => {
    hooks.effects.push(effect);
  },
}));

/** Each ResizeObserver made: what it observes, and its callback. */
const resizeObservers: { told: () => void; nodes: unknown[] }[] = [];

beforeEach(() => {
  hooks.refs = [];
  hooks.at = 0;
  hooks.effects = [];
  resizeObservers.length = 0;
  const listeners = () => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('window', { ...listeners(), devicePixelRatio: 1 });
  vi.stubGlobal('document', { ...listeners(), body: {} });
  vi.stubGlobal('getComputedStyle', () => ({ fontFamily: 'Placeholder Sans' }));
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      nodes: unknown[] = [];
      constructor(told: () => void) {
        resizeObservers.push({ told, nodes: this.nodes });
      }
      observe(node: unknown) {
        this.nodes.push(node);
      }
      disconnect() {
        this.nodes.length = 0;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

/** The host: the LIVE picture's box the warm-up fills, at a size. */
function host(width: number, height: number) {
  const box = { left: 24, top: 80, width, height };
  return {
    box,
    clientWidth: width,
    clientHeight: height,
    getBoundingClientRect: () => box,
    querySelectorAll: () => [],
    parentElement: null,
  };
}

/** The grid: its style, with the names written to it. */
function grid() {
  const written: string[] = [];
  const target: Record<string, unknown> = { setProperty: vi.fn() };
  const style = new Proxy(target, {
    set: (to, name, value) => {
      written.push(String(name));
      to[String(name)] = value;
      return true;
    },
  });
  return { style, written };
}

/** The elements of a drawn tree that are function components, by name, and whether each lies in `within`. */
function components(node: ReactNode, within: unknown, inside = false): { name: string; inside: boolean }[] {
  if (Array.isArray(node)) return node.flatMap((child: ReactNode) => components(child, within, inside));
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  // React 19 keeps an element's ref in its props.
  const element = node as ReactElement<{ children?: ReactNode; ref?: unknown }>;
  const here = inside || element.props.ref === within;
  const own = typeof element.type === 'function' ? [{ name: element.type.name, inside: here }] : [];
  return [...own, ...components(element.props.children, within, here)];
}

it('places the grid, which holds every window tile’s source, again whenever the host changes size', () => {
  const element = StructuralWarmUp({ chipless: false }) as ReactElement;
  const StructuralDrawing = element.type as (props: object) => ReactNode;
  const drawn = StructuralDrawing({});
  const [root, gridRef] = hooks.refs;
  if (!root || !gridRef) throw new Error('StructuralDrawing has no root or grid ref');
  // The Picture, whose canvas each window tile follows (Picture's followPlace(source)), is drawn inside the grid.
  expect(components(drawn, gridRef).filter((c) => c.name === 'Picture')).toEqual([
    { name: 'Picture', inside: true },
  ]);

  const at = host(640, 360);
  const placed = grid();
  root.current = at;
  gridRef.current = placed;
  const [effect] = hooks.effects;
  if (!effect) throw new Error('StructuralDrawing has no layout effect');
  const end = effect();
  // The host's own size is heard.
  expect(resizeObservers.map((o) => o.nodes)).toEqual([[at]]);
  expect(placed.style['width']).toBe('608px');
  expect(placed.style['height']).toBe('328px');

  // The host changes size, with nothing else changed: the grid is placed again by its style, which each tile hears.
  placed.written.length = 0;
  Object.assign(at, { clientWidth: 480, clientHeight: 270 });
  Object.assign(at.box, { width: 480, height: 270 });
  for (const o of resizeObservers) o.told();
  expect(placed.written).toEqual(expect.arrayContaining(['left', 'top', 'width', 'height', 'transform']));
  expect(placed.style['width']).toBe('448px');
  expect(placed.style['height']).toBe('238px');

  if (typeof end === 'function') end();
  expect(resizeObservers.map((o) => o.nodes)).toEqual([[]]);
});
