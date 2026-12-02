import { createElement, isValidElement } from 'react';
import type { EffectCallback, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tooltip } from './Tooltip';

/*
 * A tooltip shown only while its onlyWhen holds (Play's and Pause's in Audio's row, music/play-words.ts: only while
 * their words are hidden). Review N6 of s60-rail: it was checked as the tip opened, not again while it stood open, so a
 * row widened under an open tip (the window, or the live column's splitter) brought the words back beside a tooltip
 * repeating them. The real Tooltip runs here on its own hooks, without a page: its effects run as React runs them on
 * each commit, its anchor and tip are boxes, and a ResizeObserver hears what this test resizes.
 */

interface Props {
  ref?: { current: unknown };
  role?: string;
  children?: ReactNode;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  onFocus?: (event: { target: { matches: (selector: string) => boolean } }) => void;
}
interface Effect {
  deps: readonly unknown[] | undefined;
  run: EffectCallback;
  stop?: (() => void) | undefined;
  pending: boolean;
}

// One mounted Tooltip's hooks: its slots kept between renders, its effects collected by their place in it.
const hooks = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  effects: new Map<number, Effect>(),
  dirty: false,
}));
const changed = (deps: readonly unknown[] | undefined, was: readonly unknown[] | undefined) =>
  deps === undefined || was === undefined || deps.some((dep, i) => !Object.is(dep, was[i]));
vi.mock('react', async (importOriginal) => {
  const effect = (run: EffectCallback, deps?: readonly unknown[]) => {
    const index = hooks.at++;
    const was = hooks.effects.get(index);
    if (!was || changed(deps, was.deps))
      hooks.effects.set(index, { deps, run, stop: was?.stop, pending: true });
  };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useId: () => 'tip',
    useState: (initial: unknown) => {
      const index = hooks.at++;
      if (!(index in hooks.slots)) hooks.slots[index] = initial;
      return [
        hooks.slots[index],
        (value: unknown) => {
          if (Object.is(value, hooks.slots[index])) return;
          hooks.slots[index] = value;
          hooks.dirty = true;
        },
      ];
    },
    useRef: (initial: unknown) => (hooks.slots[hooks.at++] ??= { current: initial }),
    useCallback: (callback: unknown, deps: readonly unknown[]) => {
      const index = hooks.at++;
      const was = hooks.slots[index] as { callback: unknown; deps: readonly unknown[] } | undefined;
      if (!was || changed(deps, was.deps)) hooks.slots[index] = { callback, deps };
      return (hooks.slots[index] as { callback: unknown }).callback;
    },
    useEffect: effect,
    useLayoutEffect: effect,
  };
});
vi.mock('react-dom', () => ({ createPortal: (children: ReactNode) => children }));
// Its arrival and exit copies are transient-motion's own (src/main/transient-motion.test.ts), not this test's.
vi.mock('./transient-motion', () => ({ arriveTransient: () => undefined, leaveTransient: () => undefined }));

class Resize {
  static all: Resize[] = [];
  observed = new Set<unknown>();
  constructor(readonly notify: () => void) {
    Resize.all.push(this);
  }
  observe(node: unknown) {
    this.observed.add(node);
  }
  unobserve(node: unknown) {
    this.observed.delete(node);
  }
  disconnect() {
    this.observed.clear();
  }
  /** The frame after a box is resized: every observer of it hears. */
  static deliver(node: unknown) {
    for (const observer of Resize.all) if (observer.observed.has(node)) observer.notify();
  }
  static watching(node: unknown) {
    return Resize.all.filter((observer) => observer.observed.has(node)).length;
  }
}

// The button's wrapper, in the row, and the tip itself, drawn above it.
const anchor = { getBoundingClientRect: () => ({ top: 400, bottom: 432, left: 200, width: 72 }) };
const tip = {
  getBoundingClientRect: () => ({ width: 48, height: 24 }),
  classList: { contains: () => false },
};
let wordsHidden: boolean;
let props: Parameters<typeof Tooltip>[0];
let tree: ReactNode;
let tipRef: { current: unknown } | undefined;
let frames: ReturnType<typeof vi.fn>;
// The button it is for, as Tooltip takes it: an element it can describe.
const button = (label: string) =>
  createElement('button', { 'aria-label': label, 'aria-describedby': undefined });
// Whether a render or an effect set state (read through a call: the loop below cleared it before them).
const redrawn = () => hooks.dirty;

function nodes(at: ReactNode): Props[] {
  if (Array.isArray(at)) return (at as ReactNode[]).flatMap(nodes);
  if (!isValidElement<Props>(at)) return [];
  return [at.props, ...nodes(at.props.children)];
}
/** A commit: render, refs attached (the tip's let go once it is gone), then its effects, until nothing changes. */
function draw() {
  do {
    hooks.dirty = false;
    hooks.at = 0;
    tree = Tooltip(props);
    const drawn = nodes(tree);
    const wrapper = drawn.find((p) => p.onPointerEnter);
    if (wrapper?.ref) wrapper.ref.current = anchor;
    const shown = drawn.find((p) => p.role === 'tooltip');
    tipRef = shown?.ref ?? tipRef;
    if (tipRef) tipRef.current = shown ? tip : null;
    for (const effect of [...hooks.effects.values()])
      if (effect.pending) {
        effect.pending = false;
        effect.stop?.();
        const stop = effect.run();
        effect.stop = typeof stop === 'function' ? stop : undefined;
      }
  } while (redrawn());
}
const wrapper = () => nodes(tree).find((p) => p.onPointerEnter) ?? {};
const open = () => nodes(tree).some((p) => p.role === 'tooltip');
function hover() {
  wrapper().onPointerEnter?.();
  draw();
  vi.advanceTimersByTime(450);
  draw();
}
function focus() {
  wrapper().onFocus?.({ target: { matches: (selector) => selector === ':focus-visible' } });
  draw();
}
function widen() {
  wordsHidden = false;
  Resize.deliver(anchor);
  draw();
}

beforeEach(() => {
  vi.useFakeTimers();
  hooks.slots = [];
  hooks.effects = new Map();
  tipRef = undefined;
  Resize.all = [];
  wordsHidden = true;
  frames = vi.fn();
  vi.stubGlobal('ResizeObserver', Resize);
  vi.stubGlobal('requestAnimationFrame', frames);
  // The tip's portal target (react-dom's createPortal is this file's stand-in, above).
  vi.stubGlobal('document', { body: {} });
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      innerWidth: 1024,
      setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => {
        clearTimeout(id);
      },
      requestAnimationFrame: frames,
    }),
  );
  props = {
    content: 'Pause',
    describes: false,
    onlyWhen: () => wordsHidden,
    children: button('Pause'),
  };
  draw();
});
afterEach(() => {
  for (const effect of hooks.effects.values()) effect.stop?.();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a tooltip shown only while its onlyWhen holds (rail review N6)', () => {
  for (const [how, show] of [
    ['hovered', hover],
    ['reached by the keyboard', focus],
  ] as const)
    it(`goes as the row is widened under it, ${how}, and the button's words come back`, () => {
      show();
      expect(open()).toBe(true);
      widen();
      expect(open()).toBe(false);
    });

  it('stays while the row is resized and the words stay hidden', () => {
    hover();
    Resize.deliver(anchor);
    draw();
    expect(open()).toBe(true);
  });

  it('checks again with what its owner last rendered, though each render gives it a new onlyWhen', () => {
    hover();
    let roomNow = false;
    for (let i = 0; i < 3; i++) {
      props = { ...props, onlyWhen: () => !roomNow };
      draw();
    }
    roomNow = true;
    Resize.deliver(anchor);
    draw();
    expect(open()).toBe(false);
  });

  it('watches its button only while it is open, with one observer and no frame loop', () => {
    expect(Resize.watching(anchor)).toBe(0);
    hover();
    for (let i = 0; i < 3; i++) {
      props = { ...props, onlyWhen: () => wordsHidden };
      draw();
    }
    expect(Resize.watching(anchor)).toBe(1);
    expect(Resize.all).toHaveLength(1);
    wrapper().onPointerLeave?.();
    draw();
    expect(open()).toBe(false);
    expect(Resize.watching(anchor)).toBe(0);
    expect(frames).not.toHaveBeenCalled();
  });

  it('does not open after its moment when the words came back meanwhile', () => {
    wrapper().onPointerEnter?.();
    draw();
    vi.advanceTimersByTime(200);
    wordsHidden = false;
    vi.advanceTimersByTime(250);
    draw();
    expect(open()).toBe(false);
  });
});

describe('a tooltip with no onlyWhen (every other tooltip)', () => {
  it('watches nothing and is unchanged: shown after its moment, gone as the pointer leaves', () => {
    props = { content: 'Next track', children: button('Next track') };
    draw();
    hover();
    expect(open()).toBe(true);
    expect(Resize.all).toHaveLength(0);
    wrapper().onPointerLeave?.();
    draw();
    expect(open()).toBe(false);
  });
});
