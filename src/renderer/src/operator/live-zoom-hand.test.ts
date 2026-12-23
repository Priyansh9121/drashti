import { createElement, type ReactElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EngineState } from '../../../shared/engine/state';
import { backgroundShowing } from '../../../shared/picture-look';
import { ZoomablePreview } from './LiveZoom';

/*
 * A hand on LIVE zooms and moves the picture it took in the hall, and no other (alpha.31): with nothing up that can be
 * zoomed LIVE hears nothing, so a letting go was never heard, and the mouse only passing over LIVE then moved the next
 * picture on the hall's screens. The box itself, drawn without a DOM: React's refs and effects are stood in for, and what
 * it hears is called as Chromium would. Placeholder ids.
 */
const react = vi.hoisted(() => ({ at: 0, slots: [] as unknown[], due: [] as (() => unknown)[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useRef: (first: unknown) => (react.slots[react.at++] ??= { current: first }),
  useLayoutEffect: (run: () => unknown, deps: readonly unknown[]) => {
    const before = react.slots[react.at] as readonly unknown[] | undefined;
    if (!before || deps.some((dep, i) => !Object.is(dep, before[i]))) react.due.push(run);
    react.slots[react.at++] = deps;
  },
}));
const engine = vi.hoisted(() => ({ state: null as unknown }));
vi.mock('../engine/engine-store', () => ({
  useEngine: (select: (store: typeof engine) => unknown) => select(engine),
}));

type Hears = Record<string, ((event: object) => void) | undefined>;
let box: Hears;
let frames: (() => void)[];
const dispatch = vi.fn((_command: object) => Promise.resolve({ ok: true }));

/** What is up in the hall: a picture shown at this moment, or none. */
function up(startedAt: number | null): void {
  engine.state = {
    layers: {
      slide: null,
      background:
        startedAt === null ? null : { kind: 'media', media: 'image', mediaId: 'placeholder', startedAt },
    },
    pictures: {},
    liveZoom: null,
  } as unknown as EngineState;
  react.at = 0;
  const node = ZoomablePreview({
    children: createElement('i'),
    canvas: { width: 1920, height: 1080 },
    scaling: 'fit',
  }) as ReactElement<Hears & { ref: { current: unknown } }>;
  box = node.props;
  node.props.ref.current = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 180 }) };
  for (const run of react.due.splice(0)) run();
}
const hears = (what: string, x: number, buttons: number, pointerId = 1) =>
  box[what]?.({
    pointerId,
    button: 0,
    buttons,
    clientX: x,
    clientY: 90,
    currentTarget: { setPointerCapture: () => undefined },
  });
/** The zooms sent to the hall by the next frame. */
const sent = () => {
  for (const frame of frames.splice(0)) frame();
  return dispatch.mock.calls.splice(0).map(([command]) => command);
};

beforeEach(() => {
  react.slots = [];
  frames = [];
  dispatch.mockClear();
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
  vi.stubGlobal('window', { drashti: { engine: { dispatch } } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('a drag moves the picture it took, and says which showing of it', () => {
  up(1000);
  hears('onPointerDown', 100, 1);
  hears('onPointerMove', 140, 1);
  expect(sent()).toEqual([expect.objectContaining({ type: 'zoomLive', showing: backgroundShowing(1000) })]);
  hears('onPointerUp', 140, 0);
  hears('onPointerMove', 200, 0);
  expect(sent()).toEqual([]);
});
it('the show moves on to no picture under a held hand: the next picture is moved by nothing that hand did', () => {
  for (const next of [2000, 1000]) {
    react.slots = [];
    up(1000);
    hears('onPointerDown', 100, 1);
    hears('onPointerMove', 140, 1);
    // Up no more: what was still to be sent is not, and nothing is heard of the hand letting go.
    up(null);
    expect(sent()).toEqual([]);
    expect(box['onPointerUp']).toBeUndefined();
    // Another, or the same put back. The mouse goes over it, and a hand still held goes on.
    up(next);
    hears('onPointerMove', 200, 0);
    hears('onPointerMove', 240, 1);
    expect(sent()).toEqual([]);
  }
});
it('from one picture to the next under a held hand: the next stays as it is kept', () => {
  up(1000);
  hears('onPointerDown', 100, 1);
  up(2000);
  hears('onPointerMove', 160, 1);
  expect(sent()).toEqual([]);
});
it('a finger never heard to lift does not make the next one a pinch', () => {
  up(1000);
  hears('onPointerDown', 100, 1, 5);
  up(null);
  up(1000);
  hears('onPointerDown', 100, 1, 6);
  hears('onPointerMove', 160, 1, 6);
  // A pinch would have zoomed it: a drag alone does not.
  expect(sent()).toEqual([expect.objectContaining({ type: 'zoomLive', zoom: 1 })]);
});
it('a button let go where LIVE never heard it, a cancel and a lost hold: each ends the drag', () => {
  up(1000);
  for (const [what, buttons] of [
    ['onPointerMove', 0],
    ['onPointerCancel', 0],
    ['onLostPointerCapture', 0],
  ] as const) {
    hears('onPointerDown', 100, 1);
    hears(what, 180, buttons);
    hears('onPointerMove', 220, 1);
    expect(sent(), what).toEqual([]);
  }
});
