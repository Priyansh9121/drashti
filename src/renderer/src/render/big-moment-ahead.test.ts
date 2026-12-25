import type * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { UpNext } from '../../../shared/engine/state';

/*
 * The worlds of Through the universes are made while a presentation that is live or open has a slide that comes with
 * them (alpha.31): never while another change runs, and they stay for a while after, for the change that has just begun
 * draws with them.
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
/** What the page asks of React and of the computer. */
const page = vi.hoisted(() => ({
  kept: [] as { deps?: readonly unknown[]; stop?: unknown; ref?: { current: unknown } }[],
  at: 0,
  queued: [] as (() => void)[],
  open: [] as readonly string[],
  reduced: false,
  /** What it says on itself. */
  says: {} as { worlds?: string },
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  useRef: (current: unknown) => ((page.kept[page.at++] ??= {}).ref ??= { current }),
  useEffect: (run: () => unknown, deps: readonly unknown[]) => {
    const kept = (page.kept[page.at++] ??= {});
    if (kept.deps && deps.every((dep, i) => Object.is(dep, kept.deps?.[i]))) return;
    kept.deps = deps;
    page.queued.push(() => {
      if (typeof kept.stop === 'function') (kept.stop as () => void)();
      kept.stop = run();
    });
  },
}));
vi.mock('./capability', () => ({ useEffectsChip: () => true }));
vi.mock('./page-reduced-motion', () => ({ usePageReducedMotion: () => page.reduced }));
vi.mock('./clips-ahead', () => ({ usePointedChanges: () => page.open }));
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
const { chipChangesAhead, useBigMomentsAhead, worldsAhead } = await import('./big-moment-ahead');

let changes = false;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  load.mockResolvedValue(code);
  changes = false;
  page.kept = [];
  page.says = {};
  vi.stubGlobal('document', {
    querySelector: () => (changes ? {} : null),
    documentElement: { dataset: page.says },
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
  expect(page.says.worlds, 'being made').toBeUndefined();
  made(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(page.says.worlds).toBe('ready');
  stop();
  expect(page.says.worlds).toBeUndefined();
  code.holdUniverses.mockResolvedValueOnce(false);
  const second = worldsAhead();
  await vi.advanceTimersByTimeAsync(20);
  expect(page.says.worlds).toBeUndefined();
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

/** A page drawn with these, its effects run as React runs them. */
function drawnWith(next: UpNext | null, open: readonly string[] = [], reduced = false): void {
  Object.assign(page, { at: 0, open, reduced });
  useBigMomentsAhead(next, { width: 1920, height: 1080 });
  for (const run of page.queued.splice(0)) run();
}
const slide = (...chipChanges: string[]) =>
  ({ kind: 'slide', slideIndex: 1, slide: {}, chipChanges }) as unknown as UpNext;

it('has the worlds for as long as what is live or open has them, whichever slide is next', async () => {
  // Open in the operator's window, and nothing live yet.
  drawnWith(null, ['dawn', 'universes']);
  await vi.advanceTimersByTimeAsync(20);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  expect(code.changesAhead.mock.lastCall?.[1](), 'the others, without the worlds').toEqual(['dawn']);
  // Live, another open, and at its last slide: the same worlds all the while.
  drawnWith(slide('lens', 'universes'), ['dawn', 'universes']);
  drawnWith(slide('lens', 'universes'), []);
  expect(code.changesAhead.mock.lastCall?.[1]()).toEqual(['lens']);
  drawnWith(null, ['universes']);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  expect(code.letGoUniverses).not.toHaveBeenCalled();
  // Chosen no more.
  drawnWith(slide('dawn'));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.letGoUniverses).toHaveBeenCalledOnce();
});

it('makes none where motion is reduced', async () => {
  drawnWith(slide('universes'), ['universes'], true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(load).not.toHaveBeenCalled();
  drawnWith(slide('universes'), ['universes']);
  await vi.advanceTimersByTimeAsync(20);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
});
