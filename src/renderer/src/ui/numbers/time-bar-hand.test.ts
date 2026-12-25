import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { TimeBar } from './TimeBar';

/*
 * A time bar goes with the hand that holds it, and no longer (alpha.31): a release it never heard (a system box took the
 * mouse) left it held, and the mouse only passing over it went on moving the hall's video. The bar itself, drawn without
 * a DOM: React's refs and state are stood in for, and what it hears is called as Chromium would. 100 px for 100 s.
 */
const react = vi.hoisted(() => ({ at: 0, slots: [] as unknown[] }));
const focus = vi.hoisted(() => ({ byTab: false }));
vi.mock('../../operator/layout/focus-origin', () => ({ isKeyboardFocused: () => focus.byTab }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useRef: (first: unknown) => (react.slots[react.at++] ??= { current: first }),
  useState: (first: unknown) => {
    const kept = (react.slots[react.at++] ??= { value: first }) as { value: unknown };
    return [kept.value, (next: unknown) => (kept.value = next)];
  },
}));

type View = ReactElement<Record<string, unknown>>;
const elements = (node: ReactNode): View[] =>
  Array.isArray(node)
    ? node.flatMap(elements)
    : isValidElement<Record<string, unknown>>(node)
      ? [node, ...elements(node.props['children'] as ReactNode)]
      : [];
const onMove = vi.fn();
const onScrub = vi.fn();
let holds: Set<number>;
/** What the bar hears next, drawn anew before each as React does. */
function hears(what: string, x: number, buttons: number, follows = true, key = 'Escape'): boolean {
  const taken = vi.fn();
  react.at = 0;
  const bar = elements(
    TimeBar({ label: 'Placeholder', atMs: 0, durationMs: 100_000, onMove, ...(follows && { onScrub }) }),
  ).find((node) => node.props['role'] === 'slider');
  if (!bar) throw new Error('No bar');
  const own = {
    getBoundingClientRect: () => ({ left: 0, width: 100 }),
    focus: () => undefined,
    setPointerCapture: (id: number) => holds.add(id),
    hasPointerCapture: (id: number) => holds.has(id),
    releasePointerCapture: (id: number) => holds.delete(id),
  };
  (bar.props['ref'] as { current: unknown }).current = own;
  (bar.props[what] as (event: object) => void)({
    pointerId: 1,
    button: 0,
    buttons,
    clientX: x,
    key,
    currentTarget: own,
    preventDefault: taken,
    stopPropagation: taken,
  });
  return taken.mock.calls.length > 0;
}
/** The ways a hand is gone that are no `pointerup`: a move with no button held, a cancel, a lost hold. */
const GONE = ['onPointerMove', 'onPointerCancel', 'onLostPointerCapture'] as const;

beforeEach(() => {
  react.slots = [];
  holds = new Set();
  onMove.mockClear();
  onScrub.mockClear();
});

it('a clicker’s Next and Back after the mouse was on it are the show’s, never the hall’s video half a minute back', () => {
  const press = (key: string) => hears('onKeyDown', 0, 0, true, key);
  focus.byTab = false;
  expect([press('PageDown'), press('PageUp')]).toEqual([false, false]);
  expect(onMove).not.toHaveBeenCalled();
  // The arrows go on in its fine steps; reached with Tab, all its keys are its own.
  expect(press('ArrowRight')).toBe(true);
  focus.byTab = true;
  expect(press('PageUp')).toBe(true);
  expect(onMove.mock.calls).toEqual([[5000], [30_000]]);
});

it('goes with the hand, and is moved once, to where it is let go', () => {
  hears('onPointerDown', 10, 1);
  hears('onPointerMove', 40, 1);
  expect(onScrub.mock.calls).toEqual([[40_000]]);
  hears('onPointerUp', 40, 0);
  hears('onPointerMove', 80, 0);
  expect(onScrub).toHaveBeenCalledOnce();
  expect(onMove.mock.calls).toEqual([[40_000]]);
});
it.each(GONE)('no release heard (%s): the video plays on from where the hand last held it', (gone) => {
  hears('onPointerDown', 10, 1);
  hears('onPointerMove', 40, 1);
  hears(gone, 70, 0);
  // The mouse goes on over it, and another press elsewhere is let go over it.
  hears('onPointerMove', 80, 0);
  hears('onPointerMove', 90, 1);
  hears('onPointerUp', 90, 0);
  expect(onScrub.mock.calls).toEqual([[40_000]]);
  expect(onMove.mock.calls).toEqual([[40_000]]);
  expect(holds.size).toBe(0);
});
it.each(GONE)('no release heard (%s), and the hall has seen nothing of it: nothing moves', (gone) => {
  // A press that never moved; and a sound's bar, or a phone's, which nothing follows until it is let go.
  hears('onPointerDown', 10, 1);
  hears(gone, 70, 0);
  hears('onPointerDown', 10, 1, false);
  hears('onPointerMove', 40, 1, false);
  hears(gone, 70, 0, false);
  hears('onPointerUp', 90, 0, false);
  expect(onScrub).not.toHaveBeenCalled();
  expect(onMove).not.toHaveBeenCalled();
});
it('Esc still puts the video back', () => {
  hears('onPointerDown', 10, 1);
  hears('onPointerMove', 40, 1);
  hears('onKeyDown', 40, 1);
  hears('onPointerMove', 80, 1);
  expect(onScrub.mock.calls).toEqual([[40_000], [null]]);
  expect(onMove).not.toHaveBeenCalled();
});
