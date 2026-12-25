import type * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { UpNext } from '../../../../../shared/engine/state';
import { allStands, whenStill, type Ahead } from '../../warm-up/when-still';

/*
 * The worlds of Through the universes are made while a presentation that is live or open has a slide that comes with
 * them (alpha.31): at once where Next itself does, otherwise by the rule for all that a graphics chip makes for the first
 * time (when-still.ts, the real one here). Never while another change runs, and they stay for a while after, for the
 * change that has just begun draws with them.
 */

const cancelled = vi.hoisted(() => vi.fn());
const code = vi.hoisted(() => ({
  holdUniverses: vi.fn(() => Promise.resolve(true)),
  letGoUniverses: vi.fn(),
  hearUniversesLost: vi.fn<(heard: () => void) => void>(),
  changesAhead: vi.fn((aspect: number, used: () => unknown, makeGl: unknown) => ({
    aspect,
    used: used(),
    makeGl,
  })),
  whenStill: vi.fn<(ahead: Ahead) => () => void>(),
  allStands: vi.fn<() => boolean>(),
}));
const load = vi.hoisted(() => vi.fn());
/** What the page says on itself. */
const saysOnItself = vi.hoisted((): { worlds?: string } => ({}));
/** What the page asks of React and of the computer. */
const page = vi.hoisted(() => ({
  kept: [] as { deps?: readonly unknown[]; stop?: unknown; ref?: { current: unknown } }[],
  at: 0,
  queued: [] as (() => void)[],
  open: [] as readonly string[],
  reduced: false,
  says: saysOnItself,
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
vi.mock('../../warm-up/capability', () => ({ useEffectsChip: () => true }));
vi.mock('../../slide/page-reduced-motion', () => ({ usePageReducedMotion: () => page.reduced }));
vi.mock('../../video/start/clips-ahead', () => ({ usePointedChanges: () => page.open }));
vi.mock('./big-moments-load', () => ({ bigMoments: { load } }));
vi.mock('./three-effects', () => ({
  loadThreeBackends: () => Promise.resolve({ createOutputEffectBackend: 'three.js' }),
}));
vi.mock('../../warm-up/once-drawn-idle', () => ({
  onceDrawnAndIdle: (run: () => void) => {
    const soon = setTimeout(run, 16);
    return () => {
      clearTimeout(soon);
    };
  },
}));
const { chipChangesAhead, comesThroughUniverses, useBigMomentsAhead, worldsAhead } =
  await import('./big-moment-ahead');

let changes = false;
let films: { paused: boolean; ended: boolean }[] = [];
/** A film that goes round behind the words. */
const FILM = { paused: false, ended: false };
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  load.mockResolvedValue(code);
  // The chip's other changes, as made up above, are only handed over.
  code.whenStill.mockImplementation((ahead) => ('turn' in ahead ? whenStill(ahead) : cancelled));
  code.allStands.mockImplementation(allStands);
  changes = false;
  films = [];
  page.kept = [];
  page.says = {};
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    querySelector: () => (changes ? {} : null),
    querySelectorAll: () => films,
    documentElement: { dataset: page.says },
  });
  vi.stubGlobal('requestIdleCallback', (run: () => void) => setTimeout(run, 0));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('makes them once the page is idle, and lets them go only well after Next shows another change', async () => {
  const { stop } = worldsAhead(() => true);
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
  const { stop } = worldsAhead(() => true);
  await vi.advanceTimersByTimeAsync(20);
  expect(page.says.worlds, 'being made').toBeUndefined();
  made(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(page.says.worlds).toBe('ready');
  stop();
  expect(page.says.worlds).toBeUndefined();
  code.holdUniverses.mockResolvedValueOnce(false);
  const second = worldsAhead(() => true);
  await vi.advanceTimersByTimeAsync(20);
  expect(page.says.worlds).toBeUndefined();
  second.stop();
});

it('waits for the slide that is just coming on', async () => {
  changes = true;
  const { stop } = worldsAhead(() => true);
  await vi.advanceTimersByTimeAsync(2000);
  expect(code.holdUniverses).not.toHaveBeenCalled();
  changes = false;
  await vi.advanceTimersByTimeAsync(400);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  stop();
});

it('makes them anew once the chip has taken them away, and says meanwhile that they are not there', async () => {
  const { stop } = worldsAhead(() => true);
  await vi.advanceTimersByTimeAsync(20);
  expect(page.says.worlds).toBe('ready');
  const lost = () => code.hearUniversesLost.mock.lastCall?.[0]();
  lost();
  expect(page.says.worlds).toBeUndefined();
  expect(code.letGoUniverses).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(200);
  expect(code.holdUniverses).toHaveBeenCalledTimes(2);
  expect(page.says.worlds).toBe('ready');
  stop();
  lost();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.holdUniverses).toHaveBeenCalledTimes(2);
  expect(code.letGoUniverses).toHaveBeenCalledTimes(2);
});

it('makes none when Next has moved on before they were begun, and gives back none that it never held', async () => {
  changes = true;
  const { stop } = worldsAhead(() => true);
  await vi.advanceTimersByTimeAsync(1000);
  stop();
  changes = false;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.holdUniverses).not.toHaveBeenCalled();
  // Its code on its way as Next moves on.
  const second = worldsAhead(() => true);
  let come: (piece: typeof code) => void = () => undefined;
  load.mockReturnValue(new Promise<typeof code>((resolve) => (come = resolve)));
  await vi.advanceTimersByTimeAsync(20);
  second.stop();
  come(code);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.holdUniverses).not.toHaveBeenCalled();
  expect(code.letGoUniverses).not.toHaveBeenCalled();
});

it('makes none beside a film for a slide that is not next; at once as Next comes to it, or as the film has ended', async () => {
  films = [FILM];
  let next = false;
  const first = worldsAhead(() => next);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.holdUniverses).not.toHaveBeenCalled();
  next = true;
  first.hurry();
  await vi.advanceTimersByTimeAsync(20);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  // There, they stay while the film goes on and Next has moved on.
  next = false;
  first.hurry();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  expect(code.letGoUniverses).not.toHaveBeenCalled();
  first.stop();
  const second = worldsAhead(() => false);
  await vi.advanceTimersByTimeAsync(10_000);
  films = [{ paused: false, ended: true }];
  await vi.advanceTimersByTimeAsync(1000);
  expect(code.holdUniverses, 'the show has just changed').toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(5000);
  expect(code.holdUniverses).toHaveBeenCalledTimes(2);
  second.stop();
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
function Drawn(next: UpNext | null, open: readonly string[] = [], reduced = false): void {
  Object.assign(page, { at: 0, open, reduced });
  useBigMomentsAhead(next, { width: 1920, height: 1080 });
  for (const run of page.queued.splice(0)) run();
}
const slide = (...chipChanges: string[]) =>
  ({ kind: 'slide', slideIndex: 1, slide: {}, chipChanges }) as unknown as UpNext;
/** Only what the chip's other changes are made ready with is asked about: their turns are another file's. */
const others = () => code.changesAhead.mock.lastCall?.[1]();

it('has the worlds for as long as what is live or open has them, whichever slide is next', async () => {
  // Open in the operator's window, and nothing live yet.
  Drawn(null, ['dawn', 'universes']);
  await vi.advanceTimersByTimeAsync(5000);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  expect(others(), 'without the worlds').toEqual(['dawn']);
  // Live, another open, and at its last slide: the same worlds all the while.
  Drawn(slide('lens', 'universes'), ['dawn', 'universes']);
  Drawn(slide('lens', 'universes'), []);
  expect(others()).toEqual(['lens']);
  Drawn(null, ['universes']);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  expect(code.letGoUniverses).not.toHaveBeenCalled();
  // Chosen no more.
  Drawn(slide('dawn'));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.letGoUniverses).toHaveBeenCalledOnce();
});

it('makes none where motion is reduced', async () => {
  Drawn(slide('universes'), ['universes'], true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(load).not.toHaveBeenCalled();
  Drawn(slide('universes'), ['universes']);
  await vi.advanceTimersByTimeAsync(5000);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
});

it('has them beside a film from the moment that Next itself comes with them, and not before', async () => {
  films = [FILM];
  Drawn(slide('universes'), ['universes']);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(code.holdUniverses).not.toHaveBeenCalled();
  Drawn({ ...slide('universes'), universes: true } as UpNext, ['universes']);
  await vi.advanceTimersByTimeAsync(20);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  // Pressed, and Next is another: they stay, for the presentation has them.
  Drawn(slide('universes'), ['universes']);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(code.holdUniverses).toHaveBeenCalledOnce();
  expect(code.letGoUniverses).not.toHaveBeenCalled();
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
