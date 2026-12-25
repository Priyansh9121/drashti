import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as WhenStill from './when-still';

/*
 * What is drawn ahead, for nobody to see, waits for a show that stands still: a graphics chip may hold every window for
 * some frames as it draws a thing for the first time.
 */

let still: typeof WhenStill;
/** What is up on the page (a selector of `showStands`), and its videos. */
let up: string | null;
let videos: { paused: boolean; ended: boolean; loops?: boolean }[];

beforeEach(async () => {
  vi.useFakeTimers({ now: 1_000_000 });
  vi.resetModules();
  up = null;
  videos = [];
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    documentElement: { dataset: {} },
    querySelector: (selector: string) => (up !== null && selector.includes(up) ? up : null),
    querySelectorAll: (selector: string) =>
      videos.filter((video) => !(video.loops && selector === 'video:not([data-loops])')),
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

describe('what is drawn beside a film that goes round behind the words', () => {
  const film = { paused: false, ended: false, loops: true };

  it('goes on after twenty seconds of nothing else, a turn every two seconds', async () => {
    videos = [film];
    const { seen } = wants(100, 100);
    await vi.advanceTimersByTimeAsync(19_900);
    expect(seen.turns).toBe(0);
    await vi.advanceTimersByTimeAsync(10_100);
    expect(seen.turns).toBeGreaterThanOrEqual(4);
    expect(seen.turns).toBeLessThanOrEqual(6);
    // What it holds stays between its turns.
    expect(seen.rests).toBe(0);
    // The film away, the rest comes as fast as ever.
    const { turns } = seen;
    videos = [];
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen.turns).toBeGreaterThan(turns + 20);
  });

  it('has another time than the other windows’ pages', async () => {
    const at: number[] = [];
    for (const place of [0, 1, 7]) {
      vi.resetModules();
      const nothing = { clip: null, style: null, timerId: null, onAir: false, place };
      const output = { onPointed: () => undefined, getPointed: () => Promise.resolve(nothing) };
      vi.stubGlobal('window', { drashti: { output } });
      (await import('./pointed')).hearPointing();
      still = await import('./when-still');
      videos = [film];
      const begun = Date.now();
      still.whenStill({ turn: () => (at.push(Date.now() % 2000), 'none') });
      await vi.advanceTimersByTimeAsync(30_000 - (Date.now() - begun));
    }
    expect(at.map((ms) => Math.floor(ms / 250))).toEqual([0, 1, 7]);
  });

  it('waits for a slide’s own video as ever, however long it plays', async () => {
    videos = [film, { paused: false, ended: false }];
    const { seen } = wants(100);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(seen.turns).toBe(0);
    videos = [film];
    await vi.advanceTimersByTimeAsync(3000);
    expect(seen.turns).toBeGreaterThan(0);
  });

  it('leaves a second after each change of the show', async () => {
    const { noteShowChange } = await import('../engine/show-changed');
    videos = [film];
    const { seen } = wants(100);
    await vi.advanceTimersByTimeAsync(30_000);
    const before = seen.turns;
    expect(before).toBeGreaterThan(0);
    // Pressed again and again, faster than a second.
    for (let i = 0; i < 20; i++) {
      noteShowChange();
      await vi.advanceTimersByTimeAsync(900);
    }
    expect(seen.turns).toBe(before);
    await vi.advanceTimersByTimeAsync(3000);
    expect(seen.turns).toBeGreaterThan(before);
    // What it was drawing goes on where it was.
    expect(seen.rests).toBe(0);
  });

  it('leaves a countdown’s last ten seconds alone, and a second on either side', async () => {
    const { timersAre } = await import('./timer-shows/ahead');
    videos = [film];
    const { seen } = wants(100);
    await vi.advanceTimersByTimeAsync(30_000);
    const before = seen.turns;
    const timer = { kind: 'countdown', durationMs: 11_000, elapsedMs: 0, startedAt: Date.now() };
    timersAre([timer as never]);
    await vi.advanceTimersByTimeAsync(11_900);
    expect(seen.turns).toBe(before);
    await vi.advanceTimersByTimeAsync(4000);
    expect(seen.turns).toBeGreaterThan(before);
  });

  it('waits while the stream or a recording runs', async () => {
    let tell: (pointed: unknown) => void = () => undefined;
    const nothing = { clip: null, style: null, timerId: null, onAir: false, place: 0 };
    vi.stubGlobal('window', {
      drashti: {
        output: {
          onPointed: (listener: typeof tell) => (tell = listener),
          getPointed: () => Promise.resolve({ ...nothing, onAir: true }),
        },
      },
    });
    const { hearPointing } = await import('./pointed');
    hearPointing();
    videos = [film];
    const { seen } = wants(100);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen.turns).toBe(0);
    tell(nothing);
    await vi.advanceTimersByTimeAsync(3000);
    expect(seen.turns).toBeGreaterThan(0);
  });
});

describe('what is about to be wanted', () => {
  it('goes first and at once, whatever plays, and the others go on waiting', async () => {
    videos = [{ paused: false, ended: false }];
    const other = wants(100);
    await vi.advanceTimersByTimeAsync(500);
    let turns = 0;
    still.whenStill({ now: () => true, turn: () => (++turns < 3 ? 'more' : 'none') });
    await vi.advanceTimersByTimeAsync(100);
    expect(turns).toBe(3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(other.seen.turns).toBe(0);
  });

  it('waits only for a slide or a lower third on its way in or out', async () => {
    up = '[data-transition]';
    let turns = 0;
    still.whenStill({ now: () => true, turn: () => (++turns, 'none') });
    await vi.advanceTimersByTimeAsync(700);
    expect(turns).toBe(0);
    up = null;
    await vi.advanceTimersByTimeAsync(150);
    expect(turns).toBe(1);
  });
});
