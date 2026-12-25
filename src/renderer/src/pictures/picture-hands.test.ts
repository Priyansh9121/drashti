import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { FULL_CROP, PLAIN } from '../../../shared/slides/picture-look';
import { CropBox } from './CropBox';
import { EditorForm } from './PictureEditor';

/*
 * What a hand holds in the Picture editor, and in the crop's box wherever it is, goes with it only while it is held
 * (alpha.31): a letting go this never heard left it held, and the mouse going over it, or another window's keys, did the
 * rest. The parts themselves, drawn without a DOM: React's own are stood in for, and what they hear is called as Chromium
 * would. Placeholder names.
 */
const react = vi.hoisted(() => ({ at: 0, slots: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useRef: (first: unknown) => (react.slots[react.at++] ??= { current: first }),
  useState: (first: unknown) => {
    const at = react.at++;
    const kept = (react.slots[at] ??= {
      value: typeof first === 'function' ? (first as () => unknown)() : first,
    }) as { value: unknown };
    return [
      kept.value,
      (next: unknown) => {
        kept.value = typeof next === 'function' ? (next as (was: unknown) => unknown)(kept.value) : next;
      },
    ];
  },
  useEffect: () => undefined,
  useLayoutEffect: () => undefined,
}));

type View = ReactElement<Record<string, unknown>>;
const elements = (node: ReactNode): View[] =>
  Array.isArray(node)
    ? node.flatMap(elements)
    : isValidElement<Record<string, unknown>>(node)
      ? [node, ...elements(node.props['children'] as ReactNode)]
      : [];
const frame = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 200 }) };
const part = (tree: View[], name: string, is: unknown): View => {
  const found = tree.find((node) => node.props[name] === is);
  if (!found) throw new Error(`Not drawn: ${String(is)}`);
  return found;
};
const hears = (on: View, what: string, event: object = {}) =>
  (on.props[what] as ((event: object) => void) | undefined)?.({
    pointerId: 1,
    clientY: 50,
    currentTarget: { setPointerCapture: () => undefined, dataset: { edge: on.props['data-edge'] } },
    stopPropagation: () => undefined,
    ...event,
  });
/** The ways a hand lets go that are no `pointerup`: heard late, by a move with no button held, or taken away. */
const UNHEARD = [
  ['onPointerMove', 0],
  ['onPointerCancel', 0],
  ['onLostPointerCapture', 0],
] as const;

beforeEach(() => {
  react.slots = [];
});

it('the crop’s box and its handles stay as they were left', () => {
  const change = vi.fn();
  const draw = () => {
    react.at = 0;
    return elements(
      CropBox({
        frame: { current: frame as unknown as HTMLElement },
        picture: { left: 0, top: 0, width: 100, height: 100 },
        crop: FULL_CROP,
        change,
        shape: 'free',
        turned: { width: 400, height: 200 },
      }),
    );
  };
  for (const edge of ['move', 'se']) {
    const on = part(draw(), 'data-edge', edge);
    change.mockClear();
    hears(on, 'onPointerDown', { clientX: 100, buttons: 1 });
    hears(on, 'onPointerMove', { clientX: 90, buttons: 1 });
    expect(change, edge).toHaveBeenCalledOnce();
    for (const [what, buttons] of UNHEARD) {
      hears(on, 'onPointerDown', { clientX: 100, buttons: 1 });
      change.mockClear();
      hears(on, what, { clientX: 80, buttons });
      hears(on, 'onPointerMove', { clientX: 60, buttons: 1 });
      expect(change, `${edge}, ${what}`).not.toHaveBeenCalled();
    }
  }
});

it('one stray move with no button is not a letting go; a second one is, or one that comes late', () => {
  const change = vi.fn();
  react.at = 0;
  const tree = elements(
    CropBox({
      frame: { current: frame as unknown as HTMLElement },
      picture: { left: 0, top: 0, width: 100, height: 100 },
      crop: FULL_CROP,
      change,
      shape: 'free',
      turned: { width: 400, height: 200 },
    }),
  );
  const on = part(tree, 'data-edge', 'se');
  let now = 10_000;
  /** What a drag's last move does, held again, after the moves with no button that came so long after each other. */
  const after = (...waits: number[]) => {
    now += 1000;
    hears(on, 'onPointerDown', { clientX: 100, buttons: 1, timeStamp: now });
    hears(on, 'onPointerMove', { clientX: 90, buttons: 1, timeStamp: (now += 16) });
    change.mockClear();
    for (const wait of waits)
      hears(on, 'onPointerMove', { clientX: 300, buttons: 0, timeStamp: (now += wait) });
    expect(change, 'a move with no button moves nothing').not.toHaveBeenCalled();
    hears(on, 'onPointerMove', { clientX: 60, buttons: 1, timeStamp: (now += 16) });
    return change.mock.calls.length;
  };
  expect(after(16)).toBe(1);
  expect(after(16, 16)).toBe(0);
  expect(after(150)).toBe(0);
  // Each drag anew: the stray of the one before is forgotten.
  expect(after(16)).toBe(1);
});

const editor = () => {
  react.at = 0;
  const tree = elements(
    // Zoomed in, or there would be nowhere to move it.
    EditorForm({
      media: { id: 'placeholder', name: 'Placeholder picture' },
      start: { ...PLAIN, zoom: 3 },
      photo: false,
    }),
  );
  const view = part(tree, 'data-testid', 'pe-frame');
  (view.props['ref'] as { current: unknown }).current = frame;
  return { tree, view };
};
it('the picture moved in its frame stays as it was left', () => {
  // The first thing it keeps is its look.
  const look = () => (react.slots[0] as { value: { x: number } }).value.x;
  for (const [what, buttons] of UNHEARD) {
    react.slots = [];
    const { view } = editor();
    hears(view, 'onPointerDown', { clientX: 100, buttons: 1 });
    hears(view, 'onPointerMove', { clientX: 120, buttons: 1 });
    const left = look();
    expect(left).toBeGreaterThan(0);
    hears(view, what, { clientX: 160, buttons });
    hears(view, 'onPointerMove', { clientX: 200, buttons: 1 });
    expect(look(), what).toBe(left);
  }
});
it('Hold to see the original, held by its key, is over as the keyboard goes elsewhere', () => {
  const pressed = () => part(editor().tree, 'data-testid', 'pe-before').props['aria-pressed'];
  hears(part(editor().tree, 'data-testid', 'pe-before'), 'onKeyDown', { key: ' ' });
  expect(pressed()).toBe(true);
  hears(part(editor().tree, 'data-testid', 'pe-before'), 'onBlur');
  expect(pressed()).toBe(false);
});
