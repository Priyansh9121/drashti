import type { EffectCallback } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WarmUp, warmScenes, type WarmUpEnd } from './WarmUp';
import { clockHeld, engineNow, holdClock, onClockJump, pauseClock } from './clock';
import { nextShowing } from './SlideLayerView';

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

function render(page: 'output' | 'stream', hold = false) {
  hooks.stateIndex = 0;
  hooks.refIndex = 0;
  hooks.effects = [];
  hooks.callbacks = [];
  WarmUp({ page, canvas: { width: 1920, height: 1080 }, scaling: 'fit', hold, onDone: vi.fn() });
  const phaseEffect = hooks.effects.find((effect) => String(effect.run).includes('startWarmUpBeforeFrames'));
  expect(phaseEffect, 'production warm-up phase effect').toBeDefined();
  const owner = hooks.effects.find(
    (effect) => effect.deps?.length === 0 && String(effect.run).includes('pauseClock'),
  );
  if (owner) unmount = owner.run() as (() => void) | undefined;
  return phaseEffect?.run;
}
function enterDuring(page: 'output' | 'stream', hold = false) {
  const run = render(page, hold);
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
