import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { initialEngineState, type PipLayer } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import { DEFAULT_MESSAGE_LOOK } from '../../../../shared/messages-and-timers/message-look';
import { DEFAULT_PIP_PLACE } from '../../../../shared/pip/pip';
import { MessagePreview } from '../messages/MessageLook';
import { PipDragHandle } from './PipLive';

/*
 * The Picture in Picture box on LIVE, and a message in its form's small picture, go with the hand that holds them, and no
 * longer (alpha.31): a release never heard (a system box took the mouse) left them held, and a later one over the box, a
 * right click's too, moved it in the hall. The parts themselves, drawn without a DOM: React's refs and state are stood in
 * for, and what they hear is called as Chromium would.
 */
const react = vi.hoisted(() => ({ at: 0, slots: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useRef: (first: unknown) => (react.slots[react.at++] ??= { current: first }),
  useState: (first: unknown) => {
    const kept = (react.slots[react.at++] ??= { value: first }) as { value: unknown };
    return [kept.value, (next: unknown) => (kept.value = next)];
  },
}));
vi.mock('../../simple/simple-features-store', () => ({ useToolHere: () => true }));
const placeBox = vi.hoisted(() => vi.fn((_place: object) => Promise.resolve(null)));
vi.mock('./pip-store', () => ({ placeBox }));

type View = ReactElement<Record<string, unknown>>;
const elements = (node: ReactNode): View[] =>
  Array.isArray(node)
    ? node.flatMap(elements)
    : isValidElement<Record<string, unknown>>(node)
      ? [node, ...elements(node.props['children'] as ReactNode)]
      : [];
const part = (tree: View[], id: string) => tree.find((node) => node.props['data-testid'] === id);
const holds = new Set<number>();
/** 640 px wide where it is drawn; the message's own words stand in the middle of its picture. */
const own = {
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 }),
  querySelector: (): unknown => own,
  setPointerCapture: (id: number) => holds.add(id),
  hasPointerCapture: (id: number) => holds.has(id),
  releasePointerCapture: (id: number) => holds.delete(id),
};
const hears = (on: View | undefined, what: string, x: number, buttons: number, button = 0) =>
  (on?.props[what] as ((event: object) => void) | undefined)?.({
    pointerId: 1,
    button,
    buttons,
    clientX: x,
    clientY: 100,
    currentTarget: own,
    stopPropagation: () => undefined,
  });
/** The ways a hand is gone that are no `pointerup`: a move with no button held, a cancel, a lost hold. */
const GONE = ['onPointerMove', 'onPointerCancel', 'onLostPointerCapture'] as const;

/** LIVE's box as it is drawn, put up at this moment, or none; drawn again as long as drawing it changes what it keeps. */
function box(shownAt: number | null): { handle: View | undefined; landing: View | undefined } {
  const state = initialEngineState();
  const pip: PipLayer | null =
    shownAt === null
      ? null
      : {
          source: { kind: 'media', mediaId: 'placeholder', media: 'image' },
          place: DEFAULT_PIP_PLACE,
          swapped: false,
          shownAt,
        };
  let tree: View[];
  let kept: string;
  do {
    kept = JSON.stringify(react.slots);
    react.at = 0;
    tree = elements(
      PipDragHandle({
        state: { ...state, layers: { ...state.layers, pip } },
        canvas: { width: 1920, height: 1080 },
        look: DEFAULT_LIVE_GROUP_LOOK,
      }),
    );
  } while (kept !== JSON.stringify(react.slots));
  return { handle: part(tree, 'live-pip-handle'), landing: part(tree, 'live-pip-landing') };
}

beforeEach(() => {
  react.slots = [];
  holds.clear();
  placeBox.mockClear();
});

it('the box goes with the hand, and is placed once, where it is let go', () => {
  hears(box(1).handle, 'onPointerDown', 600, 1);
  hears(box(1).handle, 'onPointerMove', 300, 1);
  expect(box(1).landing).toBeDefined();
  hears(box(1).handle, 'onPointerUp', 200, 0);
  expect(box(1).landing).toBeUndefined();
  hears(box(1).handle, 'onPointerUp', 100, 0);
  expect(placeBox).toHaveBeenCalledOnce();
});
it.each(GONE)('no release heard (%s): the box stays, whatever is let go over it later', (gone) => {
  hears(box(1).handle, 'onPointerDown', 600, 1);
  hears(box(1).handle, 'onPointerMove', 300, 1);
  hears(box(1).handle, gone, 250, 0);
  expect(box(1).landing).toBeUndefined();
  expect(holds.size).toBe(0);
  hears(box(1).handle, 'onPointerMove', 200, 1);
  expect(box(1).landing).toBeUndefined();
  hears(box(1).handle, 'onPointerUp', 200, 0);
  expect(placeBox).not.toHaveBeenCalled();
});
it('a right click’s release never moves the box, held or not', () => {
  hears(box(1).handle, 'onPointerDown', 600, 1);
  hears(box(1).handle, 'onPointerMove', 300, 1);
  hears(box(1).handle, 'onPointerUp', 200, 0, 2);
  expect(box(1).landing).toBeUndefined();
  expect(placeBox).not.toHaveBeenCalled();
});
it('the box taken off under the hand: the next one, or the same put back, is held by nobody', () => {
  for (const next of [2, 1]) {
    react.slots = [];
    hears(box(1).handle, 'onPointerDown', 600, 1);
    hears(box(1).handle, 'onPointerMove', 300, 1);
    expect(box(null).handle).toBeUndefined();
    expect(box(next).landing).toBeUndefined();
    hears(box(next).handle, 'onPointerMove', 250, 1);
    expect(box(next).landing).toBeUndefined();
    hears(box(next).handle, 'onPointerUp', 200, 0);
  }
  // Straight from one to the next, too.
  react.slots = [];
  hears(box(1).handle, 'onPointerDown', 600, 1);
  hears(box(1).handle, 'onPointerMove', 300, 1);
  expect(box(2).landing).toBeUndefined();
  hears(box(2).handle, 'onPointerUp', 200, 0);
  expect(placeBox).not.toHaveBeenCalled();
});

it('a message in its form’s picture stays as it was left', () => {
  const onDrag = vi.fn();
  const picture = () => {
    react.at = 0;
    const view = part(
      elements(MessagePreview({ words: 'Placeholder', look: DEFAULT_MESSAGE_LOOK, onDrag })),
      'message-preview',
    );
    if (view) (view.props['ref'] as { current: unknown }).current = own;
    return view;
  };
  for (const gone of GONE) {
    hears(picture(), 'onPointerDown', 300, 1);
    hears(picture(), 'onPointerMove', 320, 1);
    expect(onDrag, gone).toHaveBeenCalledOnce();
    onDrag.mockClear();
    hears(picture(), gone, 400, 0);
    hears(picture(), 'onPointerMove', 420, 1);
    hears(picture(), 'onPointerUp', 420, 0);
    expect(onDrag, gone).not.toHaveBeenCalled();
    expect(holds.size).toBe(0);
  }
  // A right press takes nothing.
  hears(picture(), 'onPointerDown', 300, 2, 2);
  hears(picture(), 'onPointerUp', 420, 0, 2);
  expect(onDrag).not.toHaveBeenCalled();
});
