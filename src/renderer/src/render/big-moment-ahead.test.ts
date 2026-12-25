import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { UpNext } from '../../../shared/engine/state';

/*
 * The worlds of Through the universes are made while Next shows a slide that comes with them (alpha.31): never while
 * another change runs, and they stay for a while after, for the change that has just begun draws with them.
 */

const cancelled = vi.hoisted(() => vi.fn());
const code = vi.hoisted(() => ({
  holdUniverses: vi.fn(() => Promise.resolve(true)),
  letGoUniverses: vi.fn(),
  changesAhead: vi.fn((aspect: number, used: () => unknown, makeGl: unknown) => ({
    aspect,
    used: used(),
    makeGl,
  })),
  whenStill: vi.fn(() => cancelled),
}));
const load = vi.hoisted(() => vi.fn());
vi.mock('./big-moments-load', () => ({ bigMoments: { load } }));
vi.mock('./three-effects', () => ({
  loadThreeBackends: () => Promise.resolve({ createOutputEffectBackend: 'three.js' }),
}));
vi.mock('./once-drawn-idle', () => ({
  onceDrawnAndIdle: (run: () => void) => {
    const soon = setTimeout(run, 16);
    return () => {
      clearTimeout(soon);
    };
  },
}));
const { chipChangesAhead, comesThroughUniverses, worldsAhead } = await import('./big-moment-ahead');

let changes = false;
let page: { worlds?: string } = {};
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  load.mockResolvedValue(code);
  changes = false;
  page = {};
  vi.stubGlobal('document', {
    querySelector: () => (changes ? {} : null),
    documentElement: { dataset: page },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('makes them once the page is idle, and lets them go only well after Next shows another change', async () => {
  const stop = worldsAhead();
  expect(load).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(20);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  stop();
  await vi.advanceTimersByTimeAsync(5000);
  expect(code.letGoUniverses, 'the change just begun draws with them').not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.letGoUniverses).toHaveBeenCalledOnce();
});

it('says on its page when they are made, for as long as Next comes with them; never where they cannot be', async () => {
  let made: (here: boolean) => void = () => undefined;
  code.holdUniverses.mockReturnValueOnce(new Promise<boolean>((resolve) => (made = resolve)));
  const stop = worldsAhead();
  await vi.advanceTimersByTimeAsync(20);
  expect(page.worlds, 'being made').toBeUndefined();
  made(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(page.worlds).toBe('ready');
  stop();
  expect(page.worlds).toBeUndefined();
  code.holdUniverses.mockResolvedValueOnce(false);
  const second = worldsAhead();
  await vi.advanceTimersByTimeAsync(20);
  expect(page.worlds).toBeUndefined();
  second();
});

it('waits for the slide that is just coming on', async () => {
  changes = true;
  const stop = worldsAhead();
  await vi.advanceTimersByTimeAsync(2000);
  expect(load).not.toHaveBeenCalled();
  changes = false;
  await vi.advanceTimersByTimeAsync(400);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  stop();
});

it('makes none when Next has moved on before they were begun, and gives back none that it never held', async () => {
  changes = true;
  const stop = worldsAhead();
  await vi.advanceTimersByTimeAsync(1000);
  stop();
  changes = false;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(load).not.toHaveBeenCalled();
  // Its code on its way as Next moves on.
  const second = worldsAhead();
  let come: (piece: typeof code) => void = () => undefined;
  load.mockReturnValue(new Promise<typeof code>((resolve) => (come = resolve)));
  await vi.advanceTimersByTimeAsync(20);
  second();
  come(code);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.holdUniverses).not.toHaveBeenCalled();
  expect(code.letGoUniverses).not.toHaveBeenCalled();
});

it('has the changes of the chip drawn as the show stands still, and no more once the page is not to', async () => {
  const used = () => ['dawn'] as const;
  const stop = chipChangesAhead(1.6, used);
  expect(load).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(20);
  expect(code.whenStill).toHaveBeenCalledExactlyOnceWith({ aspect: 1.6, used: ['dawn'], makeGl: 'three.js' });
  expect(cancelled).not.toHaveBeenCalled();
  stop();
  expect(cancelled).toHaveBeenCalledOnce();
  // Its code on its way as the page is told not to.
  let come: (piece: typeof code) => void = () => undefined;
  load.mockReturnValue(new Promise<typeof code>((resolve) => (come = resolve)));
  const second = chipChangesAhead(1.6, used);
  await vi.advanceTimersByTimeAsync(20);
  second();
  come(code);
  await vi.advanceTimersByTimeAsync(1000);
  expect(code.whenStill).toHaveBeenCalledOnce();
});

it('knows it from the engine, and of a deck’s slide or its step from the deck itself', () => {
  const own = (kind: string) => ({ transition: { kind, durationMs: 2800 }, mode: 'instead' });
  const next = (slide: object, more: object = {}) =>
    ({ kind: 'slide', presentationId: 'p', slideIndex: 1, slide, ...more }) as unknown as UpNext;
  expect(comesThroughUniverses(null)).toBe(false);
  expect(comesThroughUniverses(next({}))).toBe(false);
  expect(comesThroughUniverses(next({}, { universes: true }))).toBe(true);
  const deck = { drashti: own('universes'), stepTransitions: { 2: own('universes'), 3: own('whirlwind') } };
  expect([0, 1, 2, 3].map((step) => comesThroughUniverses(next({ deck }, { step })))).toEqual([
    true,
    false,
    true,
    false,
  ]);
});
