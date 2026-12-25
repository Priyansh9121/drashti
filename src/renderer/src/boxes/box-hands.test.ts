import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_MESSAGE_LOOK } from '../../../shared/messages-and-timers/message-look';
import { MessageLookFields } from '../operator/messages/MessageLook';
import { BoxCanvas } from './BoxCanvas';

/*
 * A box of the stage screen's or Picture in Picture's layout, and a message in its small picture, go with the hand only
 * while it holds them (alpha.31): a letting go this never heard left them held, and the mouse going over the picture
 * moved them on. Drawn without a DOM, as pictures/picture-hands.test.ts. Placeholder names.
 */
const react = vi.hoisted(() => ({ at: 0, slots: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useRef: (first: unknown) => (react.slots[react.at++] ??= { current: first }),
  useState: (first: unknown) => {
    react.at++;
    return [first, () => undefined];
  },
  useMemo: (made: () => unknown) => made(),
}));
vi.mock('../render/slide/useElementSize', () => ({ useElementSize: () => ({ width: 1048, height: 588 }) }));

type View = ReactElement<Record<string, unknown>>;
const elements = (node: ReactNode): View[] =>
  Array.isArray(node)
    ? node.flatMap(elements)
    : isValidElement<Record<string, unknown>>(node)
      ? [node, ...elements(node.props['children'] as ReactNode)]
      : [];
const box = { left: 0, top: 0, right: 1000, bottom: 540, width: 1000, height: 540 };
const place = {
  getBoundingClientRect: () => box,
  focus: () => undefined,
  querySelector: (): object => place,
};
const hears = (on: View, what: string, event: object = {}) =>
  (on.props[what] as ((event: object) => void) | undefined)?.({
    button: 0,
    pointerId: 1,
    clientY: 100,
    target: { closest: () => null },
    currentTarget: { setPointerCapture: () => undefined, hasPointerCapture: () => false },
    preventDefault: () => undefined,
    ...event,
  });
/** The ways a hand lets go that are no `pointerup`: heard late, by a move with no button held, or taken away. */
const UNHEARD = [
  ['onPointerMove', 0],
  ['onPointerCancel', 0],
  ['onLostPointerCapture', 0],
] as const;

/** `on` is taken and moved; then let go in each of those ways, and the mouse goes over it. `moved`: how often it went. */
function staysPut(on: View, moved: () => number) {
  (on.props['ref'] as { current: unknown }).current = place;
  hears(on, 'onPointerDown', { clientX: 100, buttons: 1 });
  hears(on, 'onPointerMove', { clientX: 200, buttons: 1 });
  expect(moved()).toBe(1);
  hears(on, 'onPointerUp', { clientX: 200 });
  for (const [what, buttons] of UNHEARD) {
    hears(on, 'onPointerDown', { clientX: 100, buttons: 1 });
    const before = moved();
    hears(on, what, { clientX: 300, buttons });
    hears(on, 'onPointerMove', { clientX: 400, buttons: 1 });
    expect(moved(), what).toBe(before);
  }
}
beforeEach(() => {
  react.at = 0;
  react.slots = [];
});

it('a layout’s box stays where it was left', () => {
  const went = vi.fn();
  const [, stage] = elements(
    BoxCanvas({
      size: { width: 1000, height: 540 },
      boxes: [{ id: 'one', name: 'Placeholder box', frame: { x: 0, y: 0, width: 400, height: 300 } }],
      selected: null,
      onSelect: () => undefined,
      onChange: (_id, _frame, done) => {
        if (!done) went();
      },
      picture: null,
      label: 'Placeholder canvas',
    }),
  );
  if (!stage) throw new Error('Not drawn');
  staysPut(stage, () => went.mock.calls.length);
});

it('a message stays where it was left in its small picture', () => {
  const went = vi.fn();
  const fields = elements(
    MessageLookFields({
      words: 'Placeholder message',
      look: DEFAULT_MESSAGE_LOOK,
      seconds: null,
      onLook: went,
      onSeconds: () => undefined,
    }),
  );
  const preview = fields.find((node) => 'onDrag' in node.props);
  if (!preview) throw new Error('No small picture');
  react.at = 0;
  react.slots = [];
  const drawn = elements((preview.type as (props: object) => ReactNode)(preview.props));
  const frame = drawn.find((node) => node.props['data-testid'] === 'message-preview');
  if (!frame) throw new Error('Not drawn');
  staysPut(frame, () => went.mock.calls.length);
});
