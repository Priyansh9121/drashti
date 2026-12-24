import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/*
 * The worlds of Through the universes are made while Next shows a slide that comes with them (alpha.31): never while
 * another change runs, and they stay for a while after, for the change that has just begun draws with them.
 */

const code = vi.hoisted(() => ({
  holdUniverses: vi.fn(() => Promise.resolve(true)),
  letGoUniverses: vi.fn(),
}));
const load = vi.hoisted(() => vi.fn());
vi.mock('./big-moments-load', () => ({ bigMoments: { load } }));
vi.mock('./once-drawn-idle', () => ({
  onceDrawnAndIdle: (run: () => void) => {
    const soon = setTimeout(run, 16);
    return () => {
      clearTimeout(soon);
    };
  },
}));
const { worldsAhead } = await import('./big-moment-ahead');

let changes = false;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  load.mockResolvedValue(code);
  changes = false;
  vi.stubGlobal('document', { querySelector: () => (changes ? {} : null) });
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
