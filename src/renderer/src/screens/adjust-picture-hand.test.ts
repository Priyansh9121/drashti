import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { NO_GEOMETRY } from '../../../shared/screens/screen-geometry';
import { Preview } from './AdjustPicture';

/*
 * A corner of Adjust the picture… goes with the hand that holds it, and stays as that lets go, heard or not (alpha.31): it
 * is the hall's own picture that moves. The preview itself, drawn without a DOM: React's refs are stood in for, and what
 * it hears is called as Chromium would.
 */
const react = vi.hoisted(() => ({ at: 0, slots: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useRef: (first: unknown) => (react.slots[react.at++] ??= { current: first }),
}));

type View = ReactElement<Record<string, unknown>>;
const elements = (node: ReactNode): View[] =>
  Array.isArray(node)
    ? node.flatMap(elements)
    : isValidElement<Record<string, unknown>>(node)
      ? [node, ...elements(node.props['children'] as ReactNode)]
      : [];
const onCorners = vi.fn();
function draw() {
  react.at = 0;
  const svg = Preview({
    g: NO_GEOMETRY,
    pixels: { width: 1920, height: 1080 },
    onCorners,
    onDragStart: () => undefined,
  }) as View;
  const own = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 420, height: 240 }),
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
  };
  (svg.props['ref'] as { current: unknown }).current = own;
  const corner = elements(svg).find((node) => node.props['data-corner'] === 0);
  if (!corner) throw new Error('No corner');
  const hears = (on: View) => (what: string, x: number, buttons: number) =>
    (on.props[what] as ((event: object) => void) | undefined)?.({
      pointerId: 1,
      buttons,
      clientX: x,
      clientY: 40,
      currentTarget: own,
      preventDefault: () => undefined,
    });
  return { corner: hears(corner), svg: hears(svg) };
}
beforeEach(() => {
  react.slots = [];
  onCorners.mockClear();
});

it('a corner goes with the hand, and stays where it is let go', () => {
  const { corner, svg } = draw();
  corner('onPointerDown', 40, 1);
  svg('onPointerMove', 60, 1);
  expect(onCorners).toHaveBeenCalledOnce();
  svg('onPointerUp', 60, 0);
  svg('onPointerMove', 90, 0);
  expect(onCorners).toHaveBeenCalledOnce();
});
it('its button let go where this never heard it, a cancel and a lost hold: the mouse going over it moves nothing', () => {
  for (const [what, buttons] of [
    ['onPointerMove', 0],
    ['onPointerCancel', 0],
    ['onLostPointerCapture', 0],
  ] as const) {
    const { corner, svg } = draw();
    corner('onPointerDown', 40, 1);
    svg(what, 60, buttons);
    svg('onPointerMove', 90, 1);
    expect(onCorners, what).not.toHaveBeenCalled();
  }
});
