import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as WhenStill from './when-still';

/*
 * What is drawn ahead, for nobody to see, waits for a show that stands still: a graphics chip may hold every window for
 * some frames as it draws a thing for the first time.
 */

let still: typeof WhenStill;
/** What is up on the page (a selector of `showStands`), and its videos. */
let up: string | null;
let videos: { paused: boolean; ended: boolean }[];

beforeEach(async () => {
  vi.useFakeTimers({ now: 1_000_000 });
  vi.resetModules();
  up = null;
  videos = [];
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    documentElement: { dataset: {} },
    querySelector: () => up,
    querySelectorAll: () => videos,
  });
  vi.stubGlobal('requestIdleCallback', (run: () => void) => setTimeout(run, 0));
  still = await import('./when-still');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** One that wants so many turns. */
function wants(turns: number, pauseMs?: number) {
  const seen = { turns: 0, rests: 0 };
  const cancel = still.whenStill({
    turn: () => (++seen.turns < turns ? 'more' : 'none'),
    rest: () => seen.rests++,
    ...(pauseMs === undefined ? {} : { pauseMs }),
  });
  return { seen, cancel };
}

describe('what is drawn while the show stands still', () => {
  it('begins three seconds after it was asked for, and takes one turn after another', async () => {
    const first = wants(3, 100);
    const second = wants(1);
    await vi.advanceTimersByTimeAsync(2900);
    expect(first.seen.turns).toBe(0);
    await vi.advanceTimersByTimeAsync(250);
    expect(first.seen.turns).toBe(2);
    expect(second.seen.turns).toBe(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(first.seen).toEqual({ turns: 3, rests: 1 });
    expect(second.seen).toEqual({ turns: 1, rests: 1 });
  });

  it('stops at once as something plays or moves, gives back what it held, and goes on later', async () => {
    const { seen } = wants(100, 100);
    await vi.advanceTimersByTimeAsync(5000);
    const before = seen.turns;
    expect(before).toBeGreaterThan(5);
    videos = [{ paused: false, ended: false }];
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen.turns).toBe(before);
    expect(seen.rests).toBeGreaterThan(0);
    videos = [];
    up = 'canvas[data-timer-show]';
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen.turns).toBe(before);
    up = null;
    await vi.advanceTimersByTimeAsync(3000);
    expect(seen.turns).toBeGreaterThan(before);
  });

  it('has the code of the older lower thirds read, and then one drawn outside the page, once', async () => {
    const segmented = vi.spyOn(Intl, 'Segmenter');
    const drawn: string[] = [];
    vi.doMock('react-dom/client', () => ({
      createRoot: (box: unknown) => ({
        render: ({ props }: { props: { id: string } }) => drawn.push(`${props.id} in ${String(box)}`),
        unmount: () => drawn.push('gone'),
      }),
    }));
    Object.assign(document, { createElement: () => 'a box of its own' });
    const { authoredAhead30 } = await import('./authored-lower-third-30');
    authoredAhead30();
    authoredAhead30();
    await vi.advanceTimersByTimeAsync(2900);
    expect(segmented).not.toHaveBeenCalled();
    while (segmented.mock.calls.length === 0) await vi.advanceTimersByTimeAsync(1);
    expect(drawn).toEqual([]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(drawn).toEqual(['MX-01 in a box of its own', 'gone']);
    segmented.mockRestore();
    vi.doUnmock('react-dom/client');
  });

  it('the older lower thirds go before the films, and the films are asked for after them', async () => {
    const order: string[] = [];
    vi.doMock('./LowerThirdDrawing', () => ({ authoredAhead30: () => order.push('older') }));
    vi.doMock('./films/FilmLowerThird', () => ({ drawFilmsAhead: () => order.push('films') }));
    const { readyFilms } = await import('./films-load');
    readyFilms();
    await vi.waitFor(() => {
      expect(order).toEqual(['older', 'films']);
    });
    vi.doUnmock('./LowerThirdDrawing');
    vi.doUnmock('./films/FilmLowerThird');
  });

  it('draws nothing more once it is not wanted', async () => {
    const { seen, cancel } = wants(100);
    await vi.advanceTimersByTimeAsync(5000);
    const { turns } = seen;
    cancel();
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).toEqual({ turns, rests: 1 });
  });
});
