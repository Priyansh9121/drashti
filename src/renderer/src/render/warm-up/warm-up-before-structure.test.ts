import {
  isValidElement,
  type EffectCallback,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EarlyStructuralCanvas,
  paintStructuralWarmUp,
  StructuralWarmUp,
} from '../../ui/panels/structure-warm-up';
import {
  handOverWarmUp,
  NativeWarmUpLayer,
  settleCoverPlace,
  startWarmUpBeforeFrames,
  watchWarmUpEnd,
  type WarmUpEnd,
} from './WarmUp';

/*
 * Runs the production phase ports and StructuralDrawing/EarlyStructuralCanvas layout effects with the repository's
 * small hook/DOM stand-ins. This is not a ReactDOM mount of WarmUp or evidence of a native GPU pipeline. Only the
 * structural parent and early canvas are mounted: the image/copy components and during frame work are withheld.
 */
const hooks = vi.hoisted(() => ({ effects: [] as EffectCallback[] }));
vi.mock('react', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useRef: (initial: unknown) => ({ current: initial }),
  useLayoutEffect: (effect: EffectCallback) => {
    hooks.effects.push(effect);
  },
}));

const ends: (() => void)[] = [];
beforeEach(() => {
  hooks.effects = [];
  ends.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const listeners = () => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('window', { ...listeners(), devicePixelRatio: 1 });
  vi.stubGlobal('document', { ...listeners(), visibilityState: 'visible', body: {} });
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
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal(
    'Path2D',
    class {
      moveTo = vi.fn();
      lineTo = vi.fn();
      quadraticCurveTo = vi.fn();
      bezierCurveTo = vi.fn();
      rect = vi.fn();
      closePath = vi.fn();
    },
  );
});
afterEach(() => {
  ends.reverse().forEach((end) => end());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

interface ElementProps {
  children?: ReactNode;
  ref?: RefObject<unknown>;
  className?: string;
  'data-warm-structure'?: string;
  'data-warm-ui-drawing'?: string;
}
/** Inspect only the elements already returned by production, without running the later image/copy components. */
function find(
  node: ReactNode,
  take: (element: ReactElement<ElementProps>) => boolean,
): ReactElement<ElementProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      const found = find(child, take);
      if (found) return found;
    }
  } else if (isValidElement<ElementProps>(node)) {
    if (take(node)) return node;
    return find(node.props.children, take);
  }
  return undefined;
}
function attach(element: ReactElement<ElementProps> | undefined, value: unknown): void {
  if (!element?.props.ref) throw new Error('The selected production element has no ref');
  element.props.ref.current = value;
}

function recordingCanvas() {
  // `clipped`: under the rounded clip of the current path; `boxed`: under a clip of a shape of its own (the half-pixel
  // box of the analytically clipped drawing, warm11), drawn apart from the clipped curves around the read.
  const calls: { name: string; args: unknown[]; clipped: boolean; boxed: boolean }[] = [];
  const clips: boolean[] = [];
  const boxes: boolean[] = [];
  let clipped = false;
  let boxed = false;
  const note = (name: string, args: unknown[]) => calls.push({ name, args, clipped, boxed });
  const pen = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    fill: (...args: unknown[]) => note('fill', args),
    beginPath: () => note('beginPath', []),
    roundRect: (...args: unknown[]) => note('roundRect', args),
    rect: (...args: unknown[]) => note('rect', args),
    clip: (...args: unknown[]) => {
      if (args.length > 0) boxed = true;
      else clipped = true;
      note('clip', args);
    },
    moveTo: (...args: unknown[]) => note('moveTo', args),
    bezierCurveTo: (...args: unknown[]) => note('bezierCurveTo', args),
    stroke: (...args: unknown[]) => note('stroke', args),
    fillText: (...args: unknown[]) => note('fillText', args),
    fillRect: (...args: unknown[]) => note('fillRect', args),
    drawImage: (...args: unknown[]) => note('drawImage', args),
    save: () => {
      clips.push(clipped);
      boxes.push(boxed);
      note('save', []);
    },
    restore: () => {
      clipped = clips.pop() ?? false;
      boxed = boxes.pop() ?? false;
      note('restore', []);
    },
  };
  const canvas = { width: 512, height: 512, getContext: vi.fn(() => pen) };
  return {
    canvas,
    calls,
    clips,
    boxes,
    clipped: () => clipped,
    boxed: () => boxed,
    firstPaint: () => {
      const start = calls.findIndex((call) => call.name === 'fill' && call.args.length === 2);
      if (start < 0) return [];
      const end = calls.findIndex(
        (call, index) => index > start && call.name === 'fill' && call.args.length === 2,
      );
      return calls.slice(start, end < 0 ? undefined : end);
    },
  };
}

/** Frames are queued by the actual before registrar and delivered individually, including one already cut. */
function frames() {
  const queued: FrameRequestCallback[] = [];
  const kept: number[] = [];
  let requests = 0;
  return {
    kept,
    frame: (tick: FrameRequestCallback) => {
      queued.push(tick);
      return ++requests;
    },
    keep: (id: number) => kept.push(id),
    deliver: () => queued.shift()?.(16 * requests),
    waiting: () => queued.length,
  };
}

function lifecycle({
  page = 'live',
  chipless = false,
  phase: initialPhase = 'before',
}: { page?: 'live' | 'output' | 'stream'; chipless?: boolean; phase?: 'before' | 'during' } = {}) {
  let phase: 'before' | 'during' | 'settle' = initialPhase;
  const finished = { current: false };
  const drewFrame = { current: false };
  const uiStructure: RefObject<HTMLDivElement | null> = { current: null };
  const parent = { nodeType: 1 } as HTMLElement;
  const pen = recordingCanvas();
  const image = { decode: vi.fn(() => Promise.resolve()) };
  const queries: string[] = [];
  const root = {
    clientWidth: 640,
    clientHeight: 360,
    parentElement: null,
    getBoundingClientRect: () => ({ left: 24, top: 80, width: 640, height: 360 }),
    querySelectorAll: (selector: string) => {
      queries.push(selector);
      return selector === 'canvas' ? [pen.canvas] : selector === 'img' ? [image] : [];
    },
  } as unknown as HTMLDivElement;
  const cleanups: (() => void)[] = [];
  const detach = () => {
    cleanups
      .splice(0)
      .reverse()
      .forEach((cleanup) => cleanup());
    uiStructure.current = null;
  };
  const mount = () => {
    const layer = NativeWarmUpLayer({
      page,
      phase,
      uiParent: parent,
      canvas: { width: 1920, height: 1080 },
      chipless,
      structurePicture: 'placeholder-made-before-warm-up',
      uiDrawing: { current: null },
      uiPainted: { current: null },
      uiStructure,
    });
    if (!layer) return;
    expect(Reflect.get(layer, 'containerInfo'), 'the original portal parent').toBe(parent);
    expect(isValidElement(layer.children) ? layer.children.key : null).toBe('1920x1080');
    const structural = find(layer.children, (element) => element.type === StructuralWarmUp) as
      ReactElement<Parameters<typeof StructuralWarmUp>[0]> | undefined;
    if (!structural) throw new Error('The production portal omitted StructuralWarmUp');
    interface DrawingProps {
      rootRef?: RefObject<HTMLDivElement | null>;
      picture: string;
    }
    const selected = StructuralWarmUp(structural.props) as ReactElement<DrawingProps> | null;
    if (!selected) return;
    const draw = selected.type as (props: DrawingProps) => ReactNode;
    const drawn = draw(selected.props);
    attach(
      find(drawn, (element) => element.props['data-warm-structure'] !== undefined),
      root,
    );
    attach(
      find(drawn, (element) => element.props.className === 'overflow-hidden rounded-xl'),
      {
        style: { setProperty: vi.fn() },
      },
    );
    const early = find(drawn, (element) => element.type === EarlyStructuralCanvas);
    if (!early) throw new Error('The production structural tree omitted its early canvas');
    attach(EarlyStructuralCanvas() as ReactElement<ElementProps>, pen.canvas);
    // React runs a child's layout effect before its parent's. Both here are actual production effects.
    hooks.effects
      .splice(0)
      .reverse()
      .forEach((effect) => {
        const cleanup = effect();
        if (cleanup) cleanups.push(cleanup);
      });
  };
  mount();
  const done = vi.fn();
  const finish = vi.fn((how: WarmUpEnd) => {
    if (finished.current) return;
    finished.current = true;
    handOverWarmUp({
      how,
      drewFrame: drewFrame.current,
      ready: done,
      retire: () => {
        phase = 'settle';
        detach();
      },
    });
  });
  const stopWatch = watchWarmUpEnd({
    finish,
    mark: 'test-before-structure',
    began: { current: 0 },
    finished,
    ended: { current: vi.fn() },
  });
  const pageFrames = frames();
  const ready = vi.fn(() => {
    phase = 'during';
    detach();
    mount();
  });
  if (phase === 'before')
    startWarmUpBeforeFrames({
      drewFrame,
      live: () => !finished.current,
      keep: pageFrames.keep,
      ready,
      frame: pageFrames.frame,
    });
  ends.push(() => {
    stopWatch();
    detach();
  });
  return {
    pen,
    image,
    queries,
    root,
    phase: () => phase,
    finished,
    drewFrame,
    finish,
    ready,
    done,
    pageFrames,
  };
}

/** Before and during must exercise exactly the same actual clipped paint/read geometry. */
function expectEarlyPaint(run: ReturnType<typeof lifecycle>): void {
  const paint = run.pen.firstPaint();
  const read = paint.findIndex((call) => call.name === 'drawImage');
  for (const name of ['stroke', 'fillText']) {
    const indices = paint.flatMap((call, index) => (call.name === name && !call.boxed ? [index] : []));
    expect(indices).toHaveLength(2);
    expect(indices[0]).toBeLessThan(read);
    expect(indices[1]).toBeGreaterThan(read);
    expect(indices.map((index) => paint[index]?.clipped)).toEqual([true, true]);
  }
  expect(paint.filter((call) => call.name === 'roundRect').map((call) => call.args)).toEqual([
    [0.5, 0.5, 223, 127, 6],
    [0.5, 0.5, 223, 127, 6],
  ]);
  expect(paint[read]?.args).toEqual([run.pen.canvas, 252, 24, 8, 8, 99, 40, 8, 8]);
  expect(run.pen.clips).toEqual([]);
  expect(run.pen.clipped()).toBe(false);
  expect(run.pen.boxes).toEqual([]);
  expect(run.pen.boxed()).toBe(false);
  expect(run.image.decode).not.toHaveBeenCalled();
  expect(run.queries).not.toContain('img');
}

describe('the early native structural canvas in the production warm-up phase chain', () => {
  it('has painted two clipped strokes before the first before frame completes, with during/image work withheld', () => {
    const run = lifecycle();
    run.pageFrames.deliver();
    expect(run.drewFrame.current).toBe(true);
    expect(run.ready).not.toHaveBeenCalled();
    expect(run.phase()).toBe('before');
    expect(run.pageFrames.waiting()).toBe(1);
    expect(run.image.decode).not.toHaveBeenCalled();
    expect(run.queries).not.toContain('img');
    const paint = run.pen.firstPaint();
    expect(
      paint.filter((call) => call.name === 'stroke' && !call.boxed),
      'real early strokes after one before frame',
    ).toHaveLength(2);
    expect(paint.filter((call) => call.name === 'fillText' && !call.boxed)).toHaveLength(2);
    expectEarlyPaint(run);
  });

  it('the same fixture paints actual clipped strokes/glyphs around its non-overlapping read in during', () => {
    const run = lifecycle({ phase: 'during' });
    expectEarlyPaint(run);
  });

  it.each(
    (['before', 'during'] as const).flatMap((phase) => [
      { phase, page: 'live' as const, chipless: true },
      { phase, page: 'output' as const, chipless: false },
      { phase, page: 'stream' as const, chipless: false },
    ]),
  )('does not paint an early native canvas for $phase/$page/chipless=$chipless', (options) => {
    const run = lifecycle(options);
    expect(run.pen.calls).toEqual([]);
    expect(run.image.decode).not.toHaveBeenCalled();
  });

  it('does not create the native portal in pictures', () => {
    const phase = 'pictures';
    expect(
      NativeWarmUpLayer({
        page: 'live',
        phase,
        uiParent: { nodeType: 1 } as HTMLElement,
        canvas: { width: 1920, height: 1080 },
        chipless: false,
        structurePicture: '',
        uiDrawing: { current: null },
        uiPainted: { current: null },
        uiStructure: { current: null },
      }),
    ).toBeFalsy();
  });

  // a28-fix-cover-pipelines: the warm-up's last step draws the first wide Cover's shade as the show will, under the LIVE
  // box's rounded clip with nothing multisampled beside it (deck-cover-pipelines.spec.ts :144).
  it("keeps the painted wide copy's own layer alone in settle, and nothing without a graphics chip", () => {
    const parent = { nodeType: 1 } as HTMLElement;
    const uiDrawing = { current: null };
    const uiPainted = { current: null };
    const uiStructure = { current: null };
    const props = {
      page: 'live' as const,
      phase: 'settle' as const,
      uiParent: parent,
      canvas: { width: 1920, height: 1080 },
      structurePicture: '',
      uiDrawing,
      uiPainted,
      uiStructure,
    };
    expect(NativeWarmUpLayer({ ...props, chipless: true })).toBeFalsy();
    const layer = NativeWarmUpLayer({ ...props, chipless: false });
    if (!layer) throw new Error('The settle step made no native portal');
    expect(Reflect.get(layer, 'containerInfo'), 'the original portal parent').toBe(parent);
    expect(isValidElement(layer.children) ? layer.children.key : null).toBe('1920x1080');
    const painted = find(layer.children, (element) => element.props.ref === uiPainted);
    expect(painted?.props['data-warm-ui-drawing']).toBe('painted');
    expect(find(layer.children, (element) => element.props.ref === uiDrawing)).toBeUndefined();
    expect(find(layer.children, (element) => element.type === StructuralWarmUp)).toBeUndefined();
  });

  it("places the settle step's copy part-way in two frames of three, all the way in on the third, a pixel share over", () => {
    const device = 0.4;
    const shares = new Set<number>();
    for (let turn = 0; turn < 30; turn++) {
      const place = settleCoverPlace(turn, device);
      const share = Number(/translateX\((-?[\d.e-]+)px\)/.exec(place)?.[1]);
      expect(share).toBeGreaterThanOrEqual(0);
      expect(share).toBeLessThan(device);
      shares.add(share);
      const part = /translateX\((-?[\d.e-]+)%\)/.exec(place);
      if (turn % 3 === 2) expect(part, place).toBeNull();
      else {
        expect(Number(part?.[1]), place).toBeGreaterThanOrEqual(5);
        expect(Number(part?.[1]), place).toBeLessThanOrEqual(60);
      }
    }
    expect(shares.size).toBeGreaterThan(25);
  });

  it.each(['before', 'during'] as const)('requires the original portal parent in %s', (phase) => {
    expect(
      NativeWarmUpLayer({
        page: 'live',
        phase,
        uiParent: null,
        canvas: { width: 1920, height: 1080 },
        chipless: false,
        structurePicture: '',
        uiDrawing: { current: null },
        uiPainted: { current: null },
        uiStructure: { current: null },
      }),
    ).toBeNull();
  });

  it('the actual cap after one before frame prevents the already queued frame from painting or entering during', () => {
    const run = lifecycle();
    run.pageFrames.deliver();
    expect(run.drewFrame.current).toBe(true);
    vi.advanceTimersByTime(7999);
    expect(run.finish).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run.finish).toHaveBeenCalledExactlyOnceWith('cap');
    expect(run.phase()).toBe('settle');
    const before = run.pen.calls.length;
    run.pageFrames.deliver();
    expect(run.pen.calls).toHaveLength(before);
    expect(run.ready).not.toHaveBeenCalled();
    expect(run.phase()).toBe('settle');
    expect(run.pageFrames.waiting()).toBe(0);
    expect(run.done).not.toHaveBeenCalled();
    expect(run.image.decode).not.toHaveBeenCalled();
  });

  it('two real before frames enter during once; cap retirement unregisters the actual early painter', () => {
    const run = lifecycle();
    run.pageFrames.deliver();
    run.pageFrames.deliver();
    expect(run.pageFrames.kept).toEqual([1, 2]);
    expect(run.ready).toHaveBeenCalledTimes(1);
    expect(run.phase()).toBe('during');
    expect(run.pen.firstPaint().filter((call) => call.name === 'stroke' && !call.boxed)).toHaveLength(2);
    const before = run.pen.calls.length;
    paintStructuralWarmUp(run.root, 1);
    expect(run.pen.calls.length).toBeGreaterThan(before);
    vi.advanceTimersByTime(8000);
    expect(run.phase()).toBe('settle');
    const retired = run.pen.calls.length;
    // Even a stale host referencing the canvas must not find a nativePictures callback after its effect cleanup.
    paintStructuralWarmUp(run.root, 0);
    expect(run.pen.calls).toHaveLength(retired);
    expect(run.finish).toHaveBeenCalledExactlyOnceWith('cap');
    expect(run.image.decode).not.toHaveBeenCalled();
  });
});
