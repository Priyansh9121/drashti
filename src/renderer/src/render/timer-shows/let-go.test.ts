import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMER_SHOWS, type TimerShow } from '../../../../shared/messages-and-timers/timer-look';
import type * as Ahead from './ahead';
import type * as Kit from './kit';
import type * as LetGo from './let-go';
import type * as Store from './store';

const MINUTE = 60_000;
const FULL_HD = 1920 * 1080;
const [a, b, c] = TIMER_SHOWS;

let ahead: typeof Ahead;
let kit: typeof Kit;
let letGo: typeof LetGo;
let store: typeof Store;
/** What moves on the page, by the selector it is found with. */
let moving: string | null = null;
/** The page's canvases, each told that the graphics chip was taken from it. */
let lost: (() => void)[] = [];
/** The pictures made, by name, as often as they were. */
let made: string[] = [];

beforeEach(async () => {
  vi.useFakeTimers();
  moving = null;
  made = [];
  lost = [];
  vi.stubGlobal('document', {
    querySelector: (wanted: string) => (moving !== null && wanted.includes(moving) ? {} : null),
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({}),
        addEventListener: (what: string, tell: () => void) => {
          if (what === 'contextlost') lost.push(tell.bind(canvas));
        },
      };
      return canvas;
    },
  });
  vi.resetModules();
  [ahead, kit, letGo, store] = await Promise.all([
    import('./ahead'),
    import('./kit'),
    import('./let-go'),
    import('./store'),
  ]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A frame of a show, as paint.ts draws it: from pictures of these names, each as large as a full HD screen. */
const frame = (show: TimerShow, ...names: string[]): void => {
  letGo.drawnNow(show);
  store.drawnBy(show, () => {
    for (const name of names)
      kit.picture(name, 1920, 1080, () => {
        made.push(name);
      });
  });
};
/** Which of these the page still has: asked for by nobody's show, so that asking keeps none. */
const has = (...names: string[]): string[] => {
  const before = made.length;
  const there = names.filter((name) => {
    const count = made.length;
    kit.picture(name, 1920, 1080, () => {
      made.push(name);
    });
    return made.length === count;
  });
  made.length = before;
  return there;
};

describe('what an animated timer was drawn from', () => {
  it('stays for a minute after its last frame, so that coming back costs nothing, and then goes', () => {
    const down = letGo.holdShow(a, vi.fn());
    frame(a, 'one', 'two');
    vi.advanceTimersByTime(10 * MINUTE);
    down();
    vi.advanceTimersByTime(MINUTE - 5000);
    frame(a, 'one', 'two');
    expect(made).toEqual(['one', 'two']);
    vi.advanceTimersByTime(MINUTE - 5000);
    expect(has('one', 'two')).toEqual(['one', 'two']);
    vi.advanceTimersByTime(15_000);
    expect(has('one', 'two')).toEqual([]);
  });

  it('stays while it is up, though it stands still for an hour, and what it shares with one that has gone', () => {
    letGo.holdShow(a, vi.fn());
    frame(a, 'own', 'shared');
    frame(b, 'gone', 'shared');
    vi.advanceTimersByTime(60 * MINUTE);
    expect(has('own', 'shared', 'gone')).toEqual(['own', 'shared']);
  });

  it('up in two places, it stays until it is down in both', () => {
    const [here, there] = [letGo.holdShow(a, vi.fn()), letGo.holdShow(a, vi.fn())];
    frame(a, 'one');
    here();
    vi.advanceTimersByTime(3 * MINUTE);
    expect(has('one')).toEqual(['one']);
    there();
    vi.advanceTimersByTime(MINUTE + 10_000);
    expect(has('one')).toEqual([]);
  });

  it('stays when it was made ready for the next timer, until that timer has another look', () => {
    const over = letGo.keepAhead([b, c]);
    frame(a, 'gone');
    frame(b, 'ready');
    vi.advanceTimersByTime(30 * MINUTE);
    expect(has('gone', 'ready')).toEqual(['ready']);
    over();
    letGo.keepAhead([c]);
    vi.advanceTimersByTime(MINUTE + 10_000);
    expect(has('ready')).toEqual([]);
  });

  it.each(['[data-transition]', 'canvas[data-timer-show]'])('is not let go while %s moves', (selector) => {
    frame(a, 'one');
    moving = selector;
    vi.advanceTimersByTime(20 * MINUTE);
    expect(has('one')).toEqual(['one']);
    moving = null;
    vi.advanceTimersByTime(5000);
    expect(has('one')).toEqual([]);
  });

  it('is not let go within three seconds of a change of the show', () => {
    frame(a, 'one');
    const changes = setInterval(() => {
      ahead.showChanged(Date.now());
    }, 2000);
    vi.advanceTimersByTime(5 * MINUTE);
    expect(has('one')).toEqual(['one']);
    clearInterval(changes);
    vi.advanceTimersByTime(10_000);
    expect(has('one')).toEqual([]);
  });

  it('goes a little at a time', () => {
    const names = Array.from({ length: 12 }, (_, i) => `picture ${String(i)}`);
    frame(a, ...names);
    const stays = () => false;
    let steps = 1;
    while (store.letGoDrawings(stays, 2 * FULL_HD)) steps++;
    expect(steps).toBe(7);
    expect(has(...names)).toEqual([]);
  });

  it('is no longer counted, so that the next shows have all the room there is', () => {
    // Nineteen full HD screens are kept, twenty are not.
    const names = (of: string) => Array.from({ length: 19 }, (_, i) => `${of} ${String(i)}`);
    // The first one is there before any show has had it.
    has('a 0');
    frame(a, ...names('a'));
    vi.advanceTimersByTime(2 * MINUTE);
    letGo.holdShow(b, vi.fn());
    frame(b, ...names('b'));
    made = [];
    frame(b, ...names('b'));
    expect(made).toEqual([]);
  });

  it('goes from every kind of store: pictures by their number, sheets, soft lights', () => {
    const own = new Map<string, unknown>();
    const make = vi.fn(() => ({ pics: [kit.sheet(100, 100)[0]] }));
    const draw = () => {
      letGo.drawnNow(a);
      store.drawnBy(a, () => {
        kit.kept(own, 'one', 4, make);
      });
    };
    draw();
    draw();
    expect(make).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(MINUTE + 10_000);
    expect(own.size).toBe(0);
    draw();
    expect(make).toHaveBeenCalledTimes(2);
  });

  it('gives its memory back at once, but for a picture that something still here is made with', () => {
    const own = new Map<string, unknown>();
    const picture = (name: string) => kit.picture(name, 100, 100, () => undefined);
    const down = letGo.holdShow(b, vi.fn());
    letGo.drawnNow(a);
    const [gone, shared] = ['gone', 'shared'].map((name) => {
      let made = {} as HTMLCanvasElement;
      store.drawnBy(a, () => (made = picture(name)));
      return made;
    });
    store.drawnBy(b, () => {
      kit.kept(own, 'made with it', 4, () => ({ parts: [{ pic: shared }] }));
    });
    vi.advanceTimersByTime(MINUTE + 10_000);
    expect(has('gone', 'shared')).toEqual([]);
    expect([gone, shared]).toMatchObject([
      { width: 0, height: 0 },
      { width: 100, height: 100 },
    ]);
    down();
    vi.advanceTimersByTime(MINUTE + 10_000);
    expect(shared).toMatchObject({ width: 0, height: 0 });
  });

  it('is made anew once the graphics chip was taken away, for then every canvas is empty: once, up or not', () => {
    letGo.holdShow(a, vi.fn());
    const own = new Map<string, unknown>();
    const make = vi.fn(() => ({ parts: [{ pic: kit.sheet(100, 100)[0] }] }));
    const draw = () => {
      frame(a, 'digit 1', 'digit 2');
      store.drawnBy(a, () => {
        kit.kept(own, 'one', 4, make);
      });
    };
    frame(b, 'made ready');
    draw();
    draw();
    expect(made).toEqual(['made ready', 'digit 1', 'digit 2']);
    expect(make).toHaveBeenCalledOnce();
    const [first, ...others] = lost;
    first?.();
    draw();
    // The others say so only now: what was made since is whole.
    for (const tell of others) tell();
    draw();
    expect(made).toEqual(['made ready', 'digit 1', 'digit 2', 'digit 1', 'digit 2']);
    expect(make).toHaveBeenCalledTimes(2);
    expect(has('made ready')).toEqual([]);
    // And again, should it be taken away once more.
    lost.at(-1)?.();
    draw();
    expect(make).toHaveBeenCalledTimes(3);
  });

  it('leaves the page alone once nothing is left to let go', () => {
    frame(a, 'one');
    vi.advanceTimersByTime(2 * MINUTE);
    expect(vi.getTimerCount()).toBe(0);
  });
});
