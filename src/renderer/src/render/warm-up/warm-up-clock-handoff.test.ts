import type { EffectCallback } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WarmUp, warmScenes, type WarmUpEnd } from './WarmUp';
import { clockHeld, engineNow, holdClock, onClockJump, pauseClock } from '../timer/clock';
import { MAX_TRANSITION_MS } from '../../../../shared/slides/model';
import { nextShowing } from '../slide/SlideLayerView';
import { inWarmGroup, warmGroups, type WarmGroup } from './warm-groups';
import { STRUCTURAL_WARM_TURNS } from '../../ui/panels/structure-warm-up';

// Execute WarmUp's real phase callbacks with deferred React effects; this is not a DOM/GPU mount.
const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  refs: [] as { current: unknown }[],
  effects: [] as { run: EffectCallback; deps?: readonly unknown[] }[],
  callbacks: [] as unknown[],
  stateIndex: 0,
  refIndex: 0,
}));
vi.mock('react', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useState: (initial: unknown) => {
    const index = hooks.stateIndex++;
    if (!(index in hooks.states)) hooks.states[index] = initial;
    return [
      hooks.states[index],
      (next: unknown) => {
        hooks.states[index] =
          typeof next === 'function' ? (next as (old: unknown) => unknown)(hooks.states[index]) : next;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const index = hooks.refIndex++;
    return hooks.refs[index] ?? (hooks.refs[index] = { current: initial });
  },
  useMemo: (make: () => unknown) => make(),
  useCallback: (callback: unknown) => {
    hooks.callbacks.push(callback);
    return callback;
  },
  useEffect: (run: EffectCallback, deps?: readonly unknown[]) => {
    hooks.effects.push({ run, deps });
  },
  useLayoutEffect: () => undefined,
}));
const AT = 1_800_000_000_000;
let frames: FrameRequestCallback[] = [];
let unmount: (() => void) | undefined;
let unsubscribe: (() => void) | undefined;

beforeEach(() => {
  hooks.states = [{ phase: 'before', at: AT }];
  hooks.refs = [];
  hooks.effects = [];
  hooks.callbacks = [];
  hooks.stateIndex = 0;
  hooks.refIndex = 0;
  frames = [];
  unmount = undefined;
  unsubscribe = undefined;
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(AT);
  holdClock(null);
  pauseClock(null);
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    createElement: () => ({ getContext: () => null }),
  });
  vi.stubGlobal('requestAnimationFrame', (tick: FrameRequestCallback) => {
    frames.push(tick);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => {
  unmount?.();
  unsubscribe?.();
  pauseClock(null);
  holdClock(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Ended = (how: WarmUpEnd, ms: number, atOnce?: boolean, whole?: boolean) => void;
function render(page: 'output' | 'stream' | 'live', hold = false, onEnded?: Ended) {
  hooks.stateIndex = 0;
  hooks.refIndex = 0;
  hooks.effects = [];
  hooks.callbacks = [];
  WarmUp({
    page,
    canvas: { width: 1920, height: 1080 },
    scaling: 'fit',
    hold,
    onDone: vi.fn(),
    ...(onEnded && { onEnded }),
  });
  const phaseEffect = hooks.effects.find((effect) => String(effect.run).includes('startWarmUpBeforeFrames'));
  expect(phaseEffect, 'production warm-up phase effect').toBeDefined();
  const owner = hooks.effects.find(
    (effect) => effect.deps?.length === 0 && String(effect.run).includes('pauseClock'),
  );
  if (owner) unmount = owner.run() as (() => void) | undefined;
  return phaseEffect?.run;
}
function enterDuring(page: 'output' | 'stream' | 'live', hold = false, onEnded?: Ended) {
  const run = render(page, hold, onEnded);
  const cleanup = run?.();
  for (let n = 0; n < 8 && (hooks.states[0] as { phase: string }).phase !== 'during'; n++)
    frames.shift()?.(n * 16);
  expect((hooks.states[0] as { phase: string }).phase).toBe('during');
  return typeof cleanup === 'function' ? cleanup : () => undefined;
}
function finishPort(): (how: WarmUpEnd, atLast?: boolean) => void {
  const finish = hooks.callbacks.find(
    (callback) => typeof callback === 'function' && String(callback).includes('handOverWarmUp'),
  );
  expect(finish, 'real production finish callback').toBeDefined();
  return finish as (how: WarmUpEnd, atLast?: boolean) => void;
}

it.each(['output', 'stream'] as const)(
  'keeps %s transitions alive after a 7-second deferred during commit and phase cleanup',
  (page) => {
    const cleanup = enterDuring(page);
    const step = hooks.states[0] as { at: number };
    vi.advanceTimersByTime(7000);
    const layer = warmScenes()
      .find((scene) => scene.key === 'dissolve/bold')
      ?.state(true, step.at).layers.slide;
    expect(layer).toBeDefined();
    expect(engineNow()).toBe(step.at);
    if (layer)
      expect(nextShowing({ on: null, off: null, fade: null }, layer, engineNow()).fade).not.toBeNull();
    const jumps = vi.fn();
    unsubscribe = onClockJump(jumps);
    cleanup();
    expect(engineNow()).toBe(step.at);
    expect(jumps, 'handoff must not release and end child fades').not.toHaveBeenCalled();
  },
);

it.each(['drawn', 'error', 'unseen', 'cut', 'cap'] as const)(
  'releases the paused page clock when finish is %s',
  (how) => {
    enterDuring('output');
    vi.advanceTimersByTime(7000);
    expect(clockHeld()).toBe(true);
    finishPort()(how, true);
    expect(clockHeld()).toBe(false);
    expect(engineNow()).toBe(AT + 7000);
  },
);

it('keeps the hurry handoff paused until its cap finishes, then releases on unmount too', () => {
  enterDuring('stream');
  finishPort()('cap');
  expect(clockHeld(), 'hurry still has scenes to draw').toBe(true);
  unmount?.();
  expect(clockHeld()).toBe(false);
});

it('a test-held warm-up releases on cut and on unmount without releasing the separate test clock hold', () => {
  enterDuring('output', true);
  finishPort()('drawn');
  expect(clockHeld()).toBe(true);
  holdClock(AT - 1);
  finishPort()('cut');
  expect(engineNow()).toBe(AT - 1);
  holdClock(null);
  expect(clockHeld()).toBe(false);
});

it('during-to-hurry effect cleanup keeps the same pause, and the completed cap releases it', () => {
  const beforeCleanup = enterDuring('stream');
  beforeCleanup();
  const duringCleanup = render('stream')?.();
  finishPort()('cap');
  if (typeof duringCleanup === 'function') duringCleanup();
  expect(clockHeld()).toBe(true);
  expect(engineNow()).toBe(AT);
  const hurryCleanup = render('stream')?.();
  expect(engineNow()).toBe(AT);
  finishPort()('cap', true);
  if (typeof hurryCleanup === 'function') hurryCleanup();
  expect(clockHeld()).toBe(false);
});

it('unmount after a held ready handoff releases the warm-up pause before any during effect', () => {
  enterDuring('stream', true);
  vi.advanceTimersByTime(7000);
  expect(engineNow()).toBe(AT);
  unmount?.();
  expect(clockHeld()).toBe(false);
  expect(engineNow()).toBe(AT + 7000);
});

describe('its drawing never held twice over by the GPU (alpha.31)', () => {
  interface Drawn {
    style: { contentVisibility?: string };
  }
  const painted = (drawing: Drawn) => drawing.style.contentVisibility !== 'hidden';

  it.each(['drawn', 'cap', 'error', 'cut'] as const)(
    'ended (%s), its scenes are unpainted before the clock is let go, which draws each of them again',
    (how) => {
      enterDuring('output');
      const drawing: Drawn = { style: {} };
      const root = { querySelector: (what: string) => (what === '[data-warm-drawing]' ? drawing : null) };
      const host = hooks.callbacks.find((c) => typeof c === 'function' && String(c).includes('attachShadow'));
      (host as (el: unknown) => void)({ attachShadow: () => root });
      let letGo: boolean | null = null;
      unsubscribe = onClockJump(() => {
        letGo = painted(drawing);
      });
      expect(painted(drawing)).toBe(true);
      finishPort()(how, true);
      expect(letGo, 'painted as the clock is let go').toBe(false);
      expect(clockHeld()).toBe(false);
    },
  );
});

/** The LIVE picture's own drawing, its native copies made: only its turns run here. */
function liveDrawing() {
  const box = { width: 320, height: 180 };
  const element = () => ({
    nodeType: 1,
    clientWidth: box.width,
    clientHeight: box.height,
    parentElement: null,
    style: {},
    getBoundingClientRect: () => box,
    querySelectorAll: () => [],
  });
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  // Its states and refs in the order WarmUp makes them: all turned, then its tree and parent; its host and drawings.
  [hooks.states[4], hooks.states[6], hooks.states[7]] = [true, element(), element()];
  const parts = hooks.refs.filter((ref) => ref.current === null);
  const [host, root, painted, , copies] = parts; // then its settled copies and its speck
  expect(parts).toHaveLength(7);
  if (host && root && painted && copies) {
    [host.current, root.current, painted.current] = [element(), element(), element()];
    copies.current = { root: root.current, painted: painted.current, ...box, copies: [], device: 1 };
  }
}

describe('its cap come once it draws part-way (alpha.31)', () => {
  /** Its frames part-way, slow ones (800 ms apart), until one has been drawn; then its cap. */
  async function capped(page: 'output' | 'live' = 'output') {
    const ended = vi.fn<Ended>();
    enterDuring(page, false, ended);
    if (page === 'live') liveDrawing();
    render(page, false, ended)?.();
    frames.splice(0, frames.length - 1);
    let t = 0;
    const next = async () => {
      frames.shift()?.((t += 800));
      for (let n = 0; n < 8; n++) await Promise.resolve();
    };
    for (let n = 0; n < 3; n++) await next();
    finishPort()('cap');
    expect(ended, 'its last passes still to draw').not.toHaveBeenCalled();
    return { ended, next };
  }

  it('still draws its last passes, two frames each, and says it was all drawn', async () => {
    const { ended, next } = await capped();
    // The frame that ends its first pass; two with its pictures decoded; two a moment on.
    for (let n = 0; n < 4; n++) await next();
    expect(ended).not.toHaveBeenCalled();
    await next();
    expect(ended).toHaveBeenCalledExactlyOnceWith('cap', expect.any(Number), false, true);
    expect(clockHeld()).toBe(false);
  });

  it('LIVE: draws every native turn with its pictures decoded, and only then says it was all drawn', async () => {
    const { ended, next } = await capped('live');
    // What is left of its first pass, then a whole cycle.
    let more = 0;
    while (ended.mock.calls.length === 0 && more < 60) {
      await next();
      more++;
    }
    expect(more).toBeGreaterThanOrEqual(STRUCTURAL_WARM_TURNS);
    expect(ended).toHaveBeenCalledExactlyOnceWith('cap', expect.any(Number), false, true);
  });

  it('LIVE: never says so when its time is up before the last of them', async () => {
    const { ended, next } = await capped('live');
    for (let n = 0; n < STRUCTURAL_WARM_TURNS; n++) await next();
    expect(ended).not.toHaveBeenCalled();
    vi.advanceTimersByTime(8900);
    expect(ended).toHaveBeenCalledExactlyOnceWith('cap', expect.any(Number), false, false);
  });

  it('ends without them when they take too long, and never says it was all drawn', async () => {
    const { ended } = await capped();
    vi.advanceTimersByTime(8000);
    expect(ended).not.toHaveBeenCalled();
    vi.advanceTimersByTime(900);
    expect(ended).toHaveBeenCalledExactlyOnceWith('cap', expect.any(Number), false, false);
    expect(clockHeld()).toBe(false);
  });
});

describe('a page too large for all of its scenes at once (alpha.31)', () => {
  const SCENES = warmScenes().filter((s) => s.pages?.includes('output') ?? true);
  const SIZE = 40;
  const GROUPS = warmGroups(SCENES, SIZE);
  /** The states that say how many are in at once and which group is (WarmUp.tsx, in the order it makes them). */
  const [IN_SIZE, IN_GROUP] = [8, 9];

  /** A hall screen's page, its first group drawn as before: its frames part-way, one at a time. */
  function hall() {
    const ended = vi.fn<Ended>();
    hooks.states[IN_SIZE] = SIZE;
    enterDuring('output', false, ended);
    render('output', false, ended)?.();
    frames.splice(0, frames.length - 1);
    let t = 0;
    /** What the next frame paints: the scenes part-way or at rest, how long after the warm-up's moment, and how many in all. */
    const next = async () => {
      for (let n = 0; n < 8; n++) await Promise.resolve();
      const { list, turned } = inWarmGroup(GROUPS, hooks.states[IN_GROUP] as WarmGroup);
      const drawn = { turned: list.slice(0, turned), before: list.slice(turned), on: engineNow() - AT };
      frames.shift()?.((t += 16));
      for (let n = 0; n < 8; n++) await Promise.resolve();
      return drawn;
    };
    return { ended, next };
  }

  it('draws every scene part-way, a moment on and at rest, two groups in at most, then says it was all drawn', async () => {
    const { ended, next } = hall();
    const drawn = new Map<number, Set<string>>();
    const before = new Set(GROUPS[0]?.map((scene) => scene.key));
    for (let n = 0; n < 200 && ended.mock.calls.length === 0; n++) {
      const frame = await next();
      const at = drawn.get(frame.on) ?? new Set<string>();
      for (const scene of frame.turned) at.add(scene.key);
      for (const scene of frame.before) before.add(scene.key);
      drawn.set(frame.on, at);
      expect(frame.turned.length).toBeLessThanOrEqual(SIZE);
      expect(frame.before.length).toBeLessThanOrEqual(SIZE);
    }
    expect([...drawn.keys()]).toEqual([0, 50, MAX_TRANSITION_MS]);
    for (const at of [before, ...drawn.values()]) expect(at.size).toBe(SCENES.length);
    expect(ended).toHaveBeenCalledExactlyOnceWith('drawn', expect.any(Number), false, true);
    expect(clockHeld()).toBe(false);
  });

  it('at its cap: the groups left are drawn part-way, still one at a time, and it never says all of it was', async () => {
    const { ended, next } = hall();
    for (let n = 0; n < 3; n++) await next();
    finishPort()('cap');
    expect(ended, 'the groups left still to draw').not.toHaveBeenCalled();
    const partWay = new Set(GROUPS[0]?.map((scene) => scene.key));
    for (let n = 0; n < 200 && ended.mock.calls.length === 0; n++) {
      const frame = await next();
      expect(frame.turned.length).toBeLessThanOrEqual(SIZE);
      if (frame.on === 0) for (const scene of frame.turned) partWay.add(scene.key);
    }
    expect(partWay.size).toBe(SCENES.length);
    expect(ended).toHaveBeenCalledExactlyOnceWith('cap', expect.any(Number), false, false);
  });

  it('ends in the time its last passes have, whatever is left', async () => {
    const { ended, next } = hall();
    for (let n = 0; n < 3; n++) await next();
    finishPort()('cap');
    vi.advanceTimersByTime(8000);
    expect(ended).not.toHaveBeenCalled();
    vi.advanceTimersByTime(900);
    expect(ended).toHaveBeenCalledExactlyOnceWith('cap', expect.any(Number), false, false);
    expect(clockHeld()).toBe(false);
  });

  /** Its cap come before its first frame part-way: the rest of it is hurried (Main hears `atOnce` for it). */
  function hurried(pictures: { decode: () => Promise<void> }[] = []) {
    const ended = vi.fn<Ended>();
    hooks.states[IN_SIZE] = SIZE;
    enterDuring('output', false, ended);
    // Its tree (WarmUp.tsx, in the order it makes its states), for the pictures in it.
    if (pictures.length > 0) hooks.states[6] = { nodeType: 1, querySelectorAll: () => pictures };
    frames = [];
    const cleanup = render('output', false, ended)?.();
    finishPort()('cap');
    if (typeof cleanup === 'function') cleanup();
    frames = [];
    render('output', false, ended)?.();
    let t = 0;
    const next = async () => {
      for (let n = 0; n < 8; n++) await Promise.resolve();
      frames.shift()?.((t += 16));
      for (let n = 0; n < 8; n++) await Promise.resolve();
    };
    return { ended, next };
  }

  it('hurried, each group drawn once: says the rest of it was drawn at once', async () => {
    const { ended, next } = hurried();
    for (let n = 0; n < 200 && ended.mock.calls.length === 0; n++) await next();
    expect(ended).toHaveBeenCalledExactlyOnceWith('cap', expect.any(Number), true, false);
  });

  it('hurried, its pictures still not decoded: every group is drawn all the same, none of them waited for', async () => {
    const { ended, next } = hurried([{ decode: () => new Promise<void>(() => undefined) }]);
    const partWay = new Set<string>();
    for (let n = 0; n < 200 && ended.mock.calls.length === 0; n++) {
      const { list, turned } = inWarmGroup(GROUPS, hooks.states[IN_GROUP] as WarmGroup);
      for (const scene of list.slice(0, turned)) partWay.add(scene.key);
      await next();
    }
    expect(partWay.size).toBe(SCENES.length);
    expect(ended).toHaveBeenCalledExactlyOnceWith('cap', expect.any(Number), true, false);
  });

  it('hurried, its time up with groups left: never says so, or the next screen draws no warm-up of its own', async () => {
    const { ended, next } = hurried();
    for (let n = 0; n < 3; n++) await next();
    expect(ended).not.toHaveBeenCalled();
    finishPort()('cap', true);
    expect(ended).toHaveBeenCalledExactlyOnceWith('cap', expect.any(Number), false, false);
  });
});
