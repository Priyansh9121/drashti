import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  pauseStructuralArrival,
  watchStructuralCss,
} from '../../../../../tests/e2e/transitions/motionpanels-arrival';
import {
  structuralFrameMatches,
  waitForStructuralPaint,
} from '../../../../../tests/e2e/transitions/motionpanels-rendering';

/** A commit and a rendering frame are independent: CI can delay either beyond the entire arrival. */
describe('the structural interaction probe catches the first committed animation', () => {
  let frame: FrameRequestCallback | undefined;
  let pane: { getAnimations: () => { pause: ReturnType<typeof vi.fn> }[] } | null;
  let observers: Set<() => void>;
  const button = { click: vi.fn() };
  const animation = { pause: vi.fn() };
  const commit = (animations: (typeof animation)[]) => {
    pane = { getAnimations: () => animations };
    for (const notify of observers) notify();
  };

  beforeEach(() => {
    frame = undefined;
    pane = null;
    observers = new Set();
    vi.clearAllMocks();
    vi.stubGlobal('document', {
      documentElement: {},
      querySelector: (selector: string) => (selector === '#open' ? button : pane),
    });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frame = callback;
      return 1;
    });
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(private notify: () => void) {}
        observe() {
          observers.add(this.notify);
        }
        disconnect() {
          observers.delete(this.notify);
        }
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('pauses at commit even when the first rendering frame arrives after the entrance would finish', async () => {
    const seen = pauseStructuralArrival({ click: '#open', arrival: '#pane' });
    commit([animation]);
    // An unpaused 240 ms entrance has finished by the failed Mac probe's first frame at about 720 ms.
    commit([]);
    frame?.(720);
    expect(await seen).toBe(1);
    expect(animation.pause).toHaveBeenCalledOnce();
    expect(observers.size).toBe(0);
  });

  it('waits for the React commit when the first rendering frame precedes it', async () => {
    const seen = pauseStructuralArrival({ click: '#open', arrival: '#pane' });
    frame?.(0);
    commit([animation]);
    expect(await seen).toBe(1);
    expect(animation.pause).toHaveBeenCalledOnce();
    expect(observers.size).toBe(0);
  });

  it('still reports zero when the committed sheet is correctly suppressed under a stationary pointer', async () => {
    const seen = pauseStructuralArrival({ click: '#open', arrival: '#pane' });
    commit([]);
    frame?.(0);
    expect(await seen).toBe(0);
    expect(animation.pause).not.toHaveBeenCalled();
  });
});

describe('the structural capture contains the current marker', () => {
  const pattern = (light: boolean) =>
    Array.from({ length: 16 }, (_, index) => {
      const white = ((Math.floor(index / 4) + (index % 4)) % 2 === 0) === light;
      const color = white ? 255 : 0;
      return [color, color, color, 255];
    });

  it('rejects a nonempty readback of the previous marker and accepts the current frame', () => {
    expect(structuralFrameMatches(pattern(false), true)).toBe(false);
    expect(structuralFrameMatches(pattern(true), true)).toBe(true);
    expect(structuralFrameMatches(pattern(false), false)).toBe(true);
  });

  it('does not accept a partial or transparent image as a completed draw', () => {
    const pixels = pattern(true);
    pixels[1] = [0, 0, 0, 0];
    expect(structuralFrameMatches(pixels, true)).toBe(false);
    expect(structuralFrameMatches(pattern(true).slice(0, 15), true)).toBe(false);
  });

  it('requires every sampled cell, including the last, to have finished painting', () => {
    const pixels = pattern(true);
    pixels[15] = [128, 128, 128, 255];
    expect(structuralFrameMatches(pixels, true)).toBe(false);
    pixels[15] = [255, 255, 255, 255];
    expect(structuralFrameMatches(pixels, true)).toBe(true);
  });
});

describe('GPU probes wait for structural completion and a completed compositor draw', () => {
  function deferred() {
    let resolve: () => void = () => undefined;
    let reject: (reason: Error) => void = () => undefined;
    const promise = new Promise<void>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    return { promise, resolve, reject };
  }
  const animation = (finished: Promise<void>, endTime = 240, playState = 'running') => ({
    finished,
    playState,
    effect: { getComputedTiming: () => ({ endTime }) },
  });
  let animations: ReturnType<typeof animation>[];
  let exits: { shadowRoot: { getAnimations: () => ReturnType<typeof animation>[] } }[];
  let decoration: object | null;
  let frames: FrameRequestCallback[];
  let requested: ReturnType<typeof deferred>;
  let draw: ReturnType<typeof deferred>;
  const page = {
    evaluate: vi.fn((work: () => Promise<void>) => work()),
    screenshot: vi.fn(() => draw.promise),
  };
  async function frame() {
    await requested.promise;
    requested = deferred();
    frames.shift()?.(0);
  }
  beforeEach(() => {
    animations = [];
    exits = [];
    decoration = null;
    frames = [];
    requested = deferred();
    draw = deferred();
    vi.clearAllMocks();
    vi.stubGlobal('document', {
      getAnimations: () => [...animations],
      querySelectorAll: () => exits,
      querySelector: () => decoration,
    });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      requested.resolve();
      return frames.length;
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps a delayed animation and a separately delayed native draw inside the trace barrier', async () => {
    const arrival = deferred();
    animations = [animation(arrival.promise)];
    const completed = vi.fn();
    const ready = waitForStructuralPaint(page).then(completed);
    await Promise.resolve();
    expect(frames).toHaveLength(0);
    expect(page.screenshot).not.toHaveBeenCalled();
    arrival.resolve();
    animations = [];
    await frame();
    await Promise.resolve();
    expect(page.screenshot).toHaveBeenCalledExactlyOnceWith({ animations: 'allow', caret: 'initial' });
    expect(completed).not.toHaveBeenCalled();
    draw.resolve();
    await ready;
    expect(completed).toHaveBeenCalledOnce();
  });

  it('rescans for an animation committed by an earlier completion callback', async () => {
    const arrival = deferred();
    const membership = deferred();
    animations = [animation(arrival.promise)];
    const ready = waitForStructuralPaint(page);
    arrival.resolve();
    animations = [animation(membership.promise)];
    await frame();
    expect(page.screenshot).not.toHaveBeenCalled();
    membership.resolve();
    animations = [];
    await frame();
    draw.resolve();
    await ready;
    expect(page.screenshot).toHaveBeenCalledOnce();
  });

  it('waits for shadow-root exits and for their inert decoration to be removed', async () => {
    const exit = deferred();
    let moving = [animation(exit.promise)];
    exits = [{ shadowRoot: { getAnimations: () => moving } }];
    decoration = {};
    const ready = waitForStructuralPaint(page);
    await Promise.resolve();
    expect(frames).toHaveLength(0);
    exit.resolve();
    moving = [];
    await frame();
    expect(page.screenshot).not.toHaveBeenCalled();
    decoration = null;
    exits = [];
    await frame();
    draw.resolve();
    await ready;
    expect(page.screenshot).toHaveBeenCalledOnce();
  });

  it('accepts actual cancellation without waiting for unrelated infinite animations', async () => {
    const arrival = deferred();
    const infinite = deferred();
    animations = [animation(arrival.promise), animation(infinite.promise, Infinity)];
    const ready = waitForStructuralPaint(page);
    arrival.reject(new Error('Off cancelled the arrival'));
    animations = [animation(infinite.promise, Infinity)];
    await frame();
    draw.resolve();
    await ready;
    expect(page.screenshot).toHaveBeenCalledOnce();
  });

  it('does not wait for the light over the bar once it is held while it passes, and does while it passes', async () => {
    const light = {
      ...animation(new Promise<void>(() => undefined)),
      effect: { getComputedTiming: () => ({ endTime: 6500 }), target: { closest: () => ({}) } },
    };
    animations = [light];
    const ready = waitForStructuralPaint(page);
    await frame();
    await Promise.resolve();
    expect(page.screenshot).not.toHaveBeenCalled();
    light.playState = 'paused';
    await frame();
    draw.resolve();
    await ready;
    expect(page.screenshot).toHaveBeenCalledOnce();
  });

  it('still requires a rendered draw when Off starts no animations', async () => {
    const completed = vi.fn();
    const ready = waitForStructuralPaint(page).then(completed);
    await frame();
    await Promise.resolve();
    expect(page.screenshot).toHaveBeenCalledOnce();
    expect(completed).not.toHaveBeenCalled();
    draw.resolve();
    await ready;
    expect(completed).toHaveBeenCalledOnce();
  });

  it('awaits the native compositor capture without using the page screenshot path', async () => {
    const capture = vi.fn(() => draw.promise);
    const completed = vi.fn();
    const ready = waitForStructuralPaint(page, capture).then(completed);
    await frame();
    await Promise.resolve();
    expect(capture).toHaveBeenCalledOnce();
    expect(page.screenshot).not.toHaveBeenCalled();
    expect(completed).not.toHaveBeenCalled();
    draw.resolve();
    await ready;
    expect(completed).toHaveBeenCalledOnce();
  });

  it('does not return when a completed capture still contains the previous frame', async () => {
    const capture = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockImplementation(() => draw.promise.then(() => true));
    const completed = vi.fn();
    const ready = waitForStructuralPaint(page, capture).then(completed);
    await frame();
    const outcome = await Promise.race([
      ready.then(() => 'returned'),
      requested.promise.then(() => 'next frame'),
    ]);
    expect(outcome).toBe('next frame');
    expect(completed).not.toHaveBeenCalled();
    await frame();
    draw.resolve();
    await ready;
    expect(capture).toHaveBeenCalledTimes(2);
    expect(completed).toHaveBeenCalledOnce();
  });
});

describe('CSS arrival observation follows animation creation, not delayed start-event delivery', () => {
  let changed: (() => void) | undefined;
  let animations: Animation[];
  class CssArrival {
    animationName = 'lively-arrive';
    effect = { target: {} };
  }
  beforeEach(() => {
    changed = undefined;
    animations = [];
    vi.stubGlobal('CSSAnimation', CssArrival);
    vi.stubGlobal(
      'document',
      Object.assign(new EventTarget(), {
        documentElement: {},
        getAnimations: () => animations,
      }),
    );
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(callback: () => void) {
          changed = callback;
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('records the committed CSS animation even if it finishes before animationstart is delivered', () => {
    const record = vi.fn();
    const stop = watchStructuralCss(record);
    const arrival = new CssArrival();
    animations = [arrival as unknown as Animation];
    changed?.();
    animations = [];
    changed?.();
    expect(record).toHaveBeenCalledExactlyOnceWith(arrival.effect.target, 'lively-arrive');
    stop();
  });

  it('counts one animation object once and a replay on the same element as a second arrival', () => {
    const record = vi.fn();
    const stop = watchStructuralCss(record);
    const first = new CssArrival();
    const replay = new CssArrival();
    replay.effect.target = first.effect.target;
    animations = [first as unknown as Animation];
    changed?.();
    changed?.();
    animations = [replay as unknown as Animation];
    changed?.();
    expect(record).toHaveBeenCalledTimes(2);
    stop();
  });
});
