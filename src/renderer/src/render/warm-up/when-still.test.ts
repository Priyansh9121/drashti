import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineState } from '../../../../shared/engine/state';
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
function wants(turns: number, pauseMs?: number, chip = false) {
  const seen = { turns: 0, rests: 0 };
  const cancel = still.whenStill({
    turn: () => (++seen.turns < turns ? 'more' : 'none'),
    rest: () => seen.rests++,
    chip,
    ...(pauseMs === undefined ? {} : { pauseMs }),
  });
  return { seen, cancel };
}
/** What the show has, on whichever page it is drawn. */
async function show(its: { background?: object; pip?: object; timers?: object[] }) {
  const { useEngine } = await import('../../engine/engine-store');
  const { background = null, pip = null, timers = [] } = its;
  const layers = { audio: null, background, slide: null, pip, lowerThird: null, messages: [] };
  useEngine.setState({ state: { layers, timers } as unknown as EngineState });
}
const FILM = { kind: 'media', media: 'video', mediaId: 'placeholder-film', fit: 'fill', loop: true };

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
    const { authoredAhead30 } = await import('../lower-third/fit/authored-lower-third');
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
    vi.doMock('../lower-third/LowerThirdDrawing', () => ({ authoredAhead30: () => order.push('older') }));
    vi.doMock('../lower-third/films/FilmLowerThird', () => ({ drawFilmsAhead: () => order.push('films') }));
    const { readyFilms } = await import('../lower-third/films-load');
    readyFilms();
    await vi.waitFor(() => {
      expect(order).toEqual(['older', 'films']);
    });
    vi.doUnmock('../lower-third/LowerThirdDrawing');
    vi.doUnmock('../lower-third/films/FilmLowerThird');
  });

  it('draws nothing more once it is not wanted', async () => {
    const { seen, cancel } = wants(100);
    await vi.advanceTimersByTimeAsync(5000);
    const { turns } = seen;
    cancel();
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).toEqual({ turns, rests: 1 });
    // Told so, too, where it holds more than a rest gives back.
    const end = vi.fn();
    still.whenStill({ turn: () => 'more', end })();
    expect(end).toHaveBeenCalledOnce();
  });
});

describe('what a graphics chip makes for the first time', () => {
  const film = { paused: false, ended: false, loops: true };

  it('waits for as long as a film moves on the page, and goes on three seconds after its end', async () => {
    videos = [film];
    const { seen } = wants(100, 100, true);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(seen.turns).toBe(0);
    videos = [{ ...film, ended: true }];
    await vi.advanceTimersByTimeAsync(1900);
    expect(seen.turns).toBe(0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(seen.turns).toBeGreaterThan(5);
  });

  it.each([0, 250, 500, 750])('begins no sooner as the film is taken away, whenever (%i)', async (ms) => {
    const { noteShowChange } = await import('../../engine/show-changed');
    videos = [film];
    const { seen } = wants(100, 100, true);
    await vi.advanceTimersByTimeAsync(60_000 + ms);
    videos = [];
    noteShowChange();
    await vi.advanceTimersByTimeAsync(2990);
    expect(seen.turns).toBe(0);
    // And then one soon after the other.
    await vi.advanceTimersByTimeAsync(2500);
    expect(seen.turns).toBeGreaterThan(10);
  });

  it.each([
    ['a film', { background: { ...FILM, startedAt: 0 } }],
    ['a camera', { background: { kind: 'input', name: 'Placeholder camera' } }],
    ['a camera in the box', { pip: { source: { kind: 'input', name: 'Placeholder camera' } } }],
  ])('waits for %s that only another page draws', async (_, up) => {
    await show(up);
    const { seen } = wants(100, 100, true);
    const other = wants(1);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(seen.turns).toBe(0);
    // One that needs no chip does not wait behind it.
    expect(other.seen.turns).toBe(1);
    await show({});
    await vi.advanceTimersByTimeAsync(1900);
    expect(seen.turns).toBe(0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(seen.turns).toBeGreaterThan(5);
  });

  it('goes on once such a film is paused, or has played to its end with its last picture up', async () => {
    await show({ background: { ...FILM, startedAt: Date.now(), seek: { toMs: 0, at: 0, paused: true } } });
    const paused = wants(1, 100, true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(paused.seen.turns).toBe(1);
    await show({ background: { ...FILM, loop: false, startedAt: Date.now(), durationMs: 60_000 } });
    const over = wants(1, 100, true);
    await vi.advanceTimersByTimeAsync(62_000);
    expect(over.seen.turns).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(over.seen.turns).toBe(1);
  });

  it('goes behind the others from when nothing that it has left is in what is open', async () => {
    const order: string[] = [];
    const turns = (name: string, count: number, last?: () => boolean) =>
      still.whenStill({
        chip: true,
        turn: () => (order.push(name), order.filter((one) => one === name).length < count ? 'more' : 'none'),
        ...(last && { last }),
      });
    // Two of its four are open: those first, then all of the others.
    turns('change', 4, () => order.filter((one) => one === 'change').length >= 2);
    turns('lower third', 3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(order).toEqual([
      ...['change', 'change'],
      ...['lower third', 'lower third', 'lower third'],
      ...['change', 'change'],
    ]);
  });

  it('stops where it is as a film begins, and gives back what it held', async () => {
    const { seen } = wants(100, 100, true);
    await vi.advanceTimersByTimeAsync(4000);
    const before = seen.turns;
    expect(before).toBeGreaterThan(5);
    await show({ background: { ...FILM, startedAt: Date.now() } });
    await vi.advanceTimersByTimeAsync(600_000);
    expect(seen).toEqual({ turns: before, rests: 1 });
  });

  it('is made at once beside a film where the operator has come to it, on the stream’s page after the hall’s', async () => {
    const begins = async () => {
      let after = -1;
      const from = Date.now();
      const done = still.whenStill({
        now: () => true,
        chip: true,
        turn: () => ((after = Date.now() - from), 'none'),
      });
      await vi.advanceTimersByTimeAsync(1000);
      done();
      return after;
    };
    await show({ background: { ...FILM, startedAt: 0 } });
    expect(await begins()).toBeLessThan(20);
    (await import('./pointed')).hallGoesFirst();
    expect(await begins()).toBeGreaterThanOrEqual(250);
    expect(await begins()).toBeLessThan(270);
    // With no film there is none to hold.
    await show({});
    expect(await begins()).toBeLessThan(20);
  });
});

describe('what needs no chip, beside a film that goes round behind the words', () => {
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
    const { noteShowChange } = await import('../../engine/show-changed');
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
  });

  it('leaves the last ten seconds of any countdown alone, and a second on either side', async () => {
    videos = [film];
    const { seen } = wants(100);
    await vi.advanceTimersByTimeAsync(30_000);
    const before = seen.turns;
    const timer = { kind: 'countdown', durationMs: 11_000, elapsedMs: 0, startedAt: Date.now() };
    await show({ timers: [timer] });
    await vi.advanceTimersByTimeAsync(11_900);
    expect(seen.turns).toBe(before);
    await vi.advanceTimersByTimeAsync(4000);
    expect(seen.turns).toBeGreaterThan(before);
  });

  it('waits while the stream or a recording runs', async () => {
    let tell: (pointed: unknown) => void = () => undefined;
    const nothing = { clip: null, style: null, timerId: null, changes: [], onAir: false };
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
