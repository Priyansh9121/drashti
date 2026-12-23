import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  afterCoverFrame,
  hallScreenHere,
  LIVE_WAITS,
  liveWarmsUpAfter,
  openingGone,
  openingHolds,
  openingPrepares,
  photoWait,
  releasedBy,
  stillAfterHold,
  type FrameWatch,
  type StartFacts,
  waitToBeSeen,
  watchFrame,
  windowMayStart,
  windowWarms,
} from './opening-order';
import { OPENING_UNSEEN_HOLD_MS } from '../../../shared/opening';
import type { ScreenRole, ScreensSnapshot, ScreenState } from '../../../shared/screens';

/*
 * The order of Drashti's start under the opening (Session 57, item 6). On CI's Mac the window starting underneath took
 * the operator window's main thread for 1 to 1.3 s at a time while the opening moved, and the opening ran 2,633 ms
 * (2,864 on two cores) for its 2,000. So the window starts under the opening's black as soon as that covers it, as
 * early as before, and the opening holds, black, until the window underneath has opened; then its two seconds run with
 * nothing starting under them.
 */

/** An opening that plays, its black drawn, the screens drawn, the window underneath not yet open. */
const covered: StartFacts = {
  plan: 'plays',
  covered: true,
  screensWarming: false,
  windowOpened: false,
  windowFrameReady: false,
  windowWarming: false,
  waitedOut: false,
  startWaitedOut: false,
  windowUnseen: false,
  ended: false,
};

describe('the window underneath', () => {
  it('starts at once when no opening plays', () => {
    expect(windowMayStart({ ...covered, plan: 'none', covered: false })).toBe(true);
  });

  it('waits for the main process’s answer, so it never shows before the opening’s black', () => {
    expect(windowMayStart({ ...covered, plan: 'asking', covered: false })).toBe(false);
  });

  it('starts under the opening’s black once that has drawn, before anything moves', () => {
    expect(windowMayStart({ ...covered, covered: false })).toBe(false);
    expect(windowMayStart(covered)).toBe(true);
    // Under the screens' hold too, as before.
    expect(windowMayStart({ ...covered, screensWarming: true })).toBe(true);
  });

  it('starts within 100 ms even if a hidden window gets no animation frame', () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const covered = vi.fn();
    const dispose = afterCoverFrame(covered);
    try {
      vi.advanceTimersByTime(99);
      expect(covered).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(covered).toHaveBeenCalledOnce();
    } finally {
      dispose();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('starts at once when the opening ends, by a key or a click', () => {
    expect(windowMayStart({ ...covered, covered: false, ended: true })).toBe(true);
  });
});

describe('the opening holds, black', () => {
  it('until the window underneath has opened, so nothing starts under its two seconds', () => {
    expect(openingHolds(covered)).toBe(true);
    expect(openingHolds({ ...covered, windowOpened: true, windowFrameReady: true })).toBe(false);
  });

  it('does not start its timeline while the window is still missing frames after it opens', () => {
    const busy = { ...covered, windowOpened: true, windowFrameReady: false };
    expect(openingHolds(busy)).toBe(true);
    expect(openingHolds({ ...busy, windowFrameReady: true })).toBe(false);
    // The screens' limit is not the window's (Session 58).
    expect(openingHolds({ ...busy, waitedOut: true })).toBe(true);
    expect(openingHolds({ ...busy, startWaitedOut: true })).toBe(false);
  });

  // Session 58 (C4, Q57-32): on CI's Mac the window's own GPU warm-up was still making pipelines (100-600 ms each, every
  // window waiting) after the window had opened, and the opening's first move came 0.3-3 s late.
  it('and until the window’s own GPU warm-up is over, so its two seconds never share the GPU with it', () => {
    const warming = { ...covered, windowOpened: true, windowFrameReady: true, windowWarming: true };
    expect(openingHolds(warming)).toBe(true);
    expect(openingHolds({ ...warming, windowWarming: false })).toBe(false);
    // Past the screens' limit too: that one is theirs.
    expect(openingHolds({ ...warming, waitedOut: true })).toBe(true);
  });

  // alpha.31: with a hall screen here that warm-up waits for the hall's, seconds on a slow computer, and the opening held
  // over the controls for all of it.
  it('but never for a warm-up that waits for a hall screen’s: the opening goes as soon as the window is ready', () => {
    const ready = { ...covered, windowOpened: true, windowFrameReady: true };
    const holds = (...marks: string[]) => openingHolds({ ...ready, windowWarming: windowWarms(marks) });
    expect(holds(LIVE_WAITS)).toBe(false);
    expect(holds()).toBe(false);
    // Its chunk to come, or any step of it: held, as with no hall screen.
    for (const mark of ['coming', 'mounting', 'turning', 'before', 'during', 'settle'])
      expect(holds(mark), mark).toBe(true);
  });

  it('for OPENING_START_HOLD_MS at most for the window: then it moves, as it would', () => {
    const late = { ...covered, windowWarming: true, waitedOut: true, startWaitedOut: true };
    expect(openingHolds(late)).toBe(false);
    expect(stillAfterHold(late)).toBe(false);
  });

  it('and until the hall’s screens have drawn, as before', () => {
    expect(
      openingHolds({ ...covered, windowOpened: true, windowFrameReady: true, screensWarming: true }),
    ).toBe(true);
  });

  it('for OPENING_HOLD_MS at most for the screens: then it moves, still only when the screens were what it waited for', () => {
    const late = { ...covered, windowOpened: true, windowFrameReady: true, waitedOut: true };
    expect(openingHolds(late)).toBe(false);
    expect(stillAfterHold(late)).toBe(false);
    expect(openingHolds({ ...late, screensWarming: true })).toBe(false);
    expect(stillAfterHold({ ...late, screensWarming: true })).toBe(true);
  });

  it('never once it has ended, nor without an opening', () => {
    expect(openingHolds({ ...covered, ended: true })).toBe(false);
    expect(openingHolds({ ...covered, plan: 'none' })).toBe(false);
    expect(openingHolds({ ...covered, plan: 'asking' })).toBe(false);
  });
});

describe('the LIVE picture’s warm-up, with a hall screen here (alpha.31)', () => {
  const screens = (role: ScreenRole, state: ScreenState, nodeId: string | null = null) =>
    ({
      groups: [{ id: 'g', name: 'Placeholder group', role, screens: [{ id: 's', nodeId }] }],
      status: [{ screenId: 's', state, displayId: 1 }],
    }) as unknown as ScreensSnapshot;
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('waits where one of this computer’s own that warm up is open: not a stage screen, a paired computer’s or one off', () => {
    expect(hallScreenHere(screens('audience', 'showing'))).toBe(true);
    expect(hallScreenHere(screens('keyfill', 'showing'))).toBe(true);
    expect(hallScreenHere(screens('stage', 'showing'))).toBe(false);
    expect(hallScreenHere(screens('audience', 'showing', 'a node'))).toBe(false);
    expect(hallScreenHere(screens('audience', 'disabled'))).toBe(false);
    expect(hallScreenHere(screens('audience', 'missing-display'))).toBe(false);
    expect(hallScreenHere(null)).toBe(false);
  });

  // The owner's very old Intel Mac opened some 5 s slowly (24 Dec): with no hall screen the opening still held over the
  // finished controls until that warm-up was over, its 8 s cap at worst.
  it('waits on a weak computer with no hall screen too; a capable one alone warms up under the opening, as before', () => {
    const none = screens('audience', 'disabled');
    expect(liveWarmsUpAfter(none, 'light')).toBe(true);
    expect(liveWarmsUpAfter(null, 'light')).toBe(true);
    expect(liveWarmsUpAfter(none, 'capable')).toBe(false);
    expect(liveWarmsUpAfter(screens('audience', 'showing'), 'capable')).toBe(true);
  });

  it('then begins only once the opening has gone from the window; at once where none is over it', async () => {
    let cover: object | null = {};
    let changed: () => void = () => undefined;
    const disconnect = vi.fn();
    vi.stubGlobal('document', { body: {}, querySelector: () => cover });
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe = vi.fn();
        disconnect = disconnect;
        constructor(run: () => void) {
          changed = run;
        }
      },
    );
    const begins = vi.fn();
    void openingGone().then(begins);
    // Something else comes and goes on the page's body.
    changed();
    await Promise.resolve();
    expect(begins).not.toHaveBeenCalled();
    cover = null;
    changed();
    await Promise.resolve();
    expect(begins).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    await expect(openingGone()).resolves.toBeUndefined();
  });
});

describe('what let it go, for its figures', () => {
  const ready = { ...covered, windowOpened: true, windowFrameReady: true };
  it('everything it waits for ready', () => {
    expect(releasedBy(ready)).toBe('ready');
  });

  it('a limit, with something still not ready: the screens, the window or its warm-up', () => {
    expect(releasedBy({ ...ready, screensWarming: true, waitedOut: true })).toBe('limit');
    expect(releasedBy({ ...ready, windowWarming: true, startWaitedOut: true })).toBe('limit');
    expect(releasedBy({ ...ready, windowFrameReady: false, startWaitedOut: true })).toBe('limit');
  });
});

describe('its photo', () => {
  // CI's Mac (run 43171930738, opening.spec.ts:544 at :558): the window starting under the hold kept the page busy past
  // the photo's 600 ms, its decode lost to that timer, and the lamp lit in the photo's place.
  it('has no limit while the opening holds anyway: the photo holds nothing up then', () => {
    expect(photoWait(true, 600)).toBeNull();
  });

  it('holds it up for its limit at most once nothing else does (then the lamp lights in its place)', () => {
    expect(photoWait(false, 600)).toBe(600);
  });
});

describe('the window’s frames before it moves (Session 58)', () => {
  /**
   * Frames every 17 ms (or as given), each read `late` ms after it began, its own warm-up drawing (`warming`) or fonts
   * loading as given; the index of the frame it may move at, or null.
   */
  function readyAt(
    frames: { at: number; late?: number; warming?: boolean; fonts?: boolean }[],
  ): number | null {
    let w: FrameWatch = { previous: null, steady: 0, warmedUp: false };
    for (const [i, f] of frames.entries()) {
      const next = watchFrame(
        w,
        { at: f.at, now: f.at + (f.late ?? 2), warming: f.warming ?? false, fontsLoading: f.fonts ?? false },
        50,
        4,
      );
      if (next.ready) return i;
      w = next;
    }
    return null;
  }
  const even = (n: number, from = 0, step = 17) =>
    Array.from({ length: n }, (_, i) => ({ at: from + i * step }));

  it('with no warm-up of its own (a computer drawing without a graphics chip skips it): at the first frame on time', () => {
    // As before Session 58: the plain Windows pair moved four frames later with four for everyone (c4winb).
    expect(readyAt(even(10))).toBe(1);
  });

  it('after its own warm-up: four frames in a row on time, for what comes just after it (its fonts, two frames on)', () => {
    const frames = even(14).map((f, i) => ({ ...f, warming: i < 5 }));
    expect(readyAt(frames)).toBe(9);
  });

  it('never while its fonts load, and after them at the first frame on time when it had no warm-up', () => {
    const frames = even(10).map((f, i) => ({ ...f, fonts: i < 4 }));
    expect(readyAt(frames)).toBe(5);
  });

  it('after its warm-up, its fonts loading start the count again', () => {
    const frames = even(16).map((f, i) => ({ ...f, warming: i < 3, fonts: i >= 5 && i < 7 }));
    expect(readyAt(frames)).toBe(11);
  });

  it('a long frame (the fonts laid out, 115-560 ms on CI’s Mac) starts the count again', () => {
    const frames = [...even(3).map((f) => ({ ...f, warming: true })), ...even(3, 51), ...even(8, 85 + 300)];
    expect(readyAt(frames)).toBe(6 + 4);
  });

  it('a frame read long after it began does not count', () => {
    const frames = even(10).map((f, i) => ({ ...f, late: i === 1 ? 80 : 2 }));
    expect(readyAt(frames)).toBe(2);
  });
});

/*
 * A window covered from its start (alpha.28, a-openshown; the owner's "select the recommended"): on a Mac with one
 * display, a show screen restored over the whole operator window before that window was ever on screen. A Mac never
 * counts such a window as shown (Electron's 'show' follows its occlusion), and Chromium left the opening sound's element
 * in it at readyState 0 although Main answered its request (CI's Mac, P10: rc1, rc3, rc6). So the opening waits for
 * the window to be on screen before it prepares its photo and sound and moves: OPENING_UNSEEN_HOLD_MS at most.
 */
describe('a window covered from its start (a Mac, one display, a show screen restored over it)', () => {
  const ready = { ...covered, windowOpened: true, windowFrameReady: true };

  it('holds, black, until the window is on screen, past the window’s and the screens’ own limits too', () => {
    expect(openingHolds({ ...ready, windowUnseen: true })).toBe(true);
    expect(openingHolds({ ...ready, windowUnseen: true, waitedOut: true, startWaitedOut: true })).toBe(true);
    expect(openingHolds({ ...ready, windowUnseen: false })).toBe(false);
  });

  it('prepares neither its photo nor its sound until then, so its sound is made in a window on screen', () => {
    expect(openingPrepares({ windowUnseen: true })).toBe(false);
    expect(openingPrepares({ windowUnseen: false })).toBe(true);
  });

  it('if the window is never on screen, stops waiting after 60 s, not sooner, and then plays as before', () => {
    expect(OPENING_UNSEEN_HOLD_MS).toBe(60_000);
    vi.useFakeTimers();
    const over = vi.fn();
    const dispose = waitToBeSeen(true, over);
    try {
      vi.advanceTimersByTime(59_999);
      expect(over).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(over).toHaveBeenCalledOnce();
      // Then windowUnseen is false: every answer is today's (the 768 below), so it plays, its photo and sound made.
      expect(openingHolds({ ...ready, windowUnseen: false })).toBe(false);
      expect(openingPrepares({ windowUnseen: false })).toBe(true);
    } finally {
      dispose();
      vi.useRealTimers();
    }
  });

  it('waits for nothing, no timer at all, when nothing covers the window', () => {
    vi.useFakeTimers();
    const over = vi.fn();
    const dispose = waitToBeSeen(false, over);
    try {
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(120_000);
      expect(over).not.toHaveBeenCalled();
    } finally {
      dispose();
      vi.useRealTimers();
    }
  });

  it('stops waiting at once when the window comes on screen first', () => {
    vi.useFakeTimers();
    const over = vi.fn();
    const dispose = waitToBeSeen(true, over);
    try {
      vi.advanceTimersByTime(3000);
      dispose();
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(120_000);
      expect(over).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('never once it has ended, nor without an opening', () => {
    expect(openingHolds({ ...ready, windowUnseen: true, ended: true })).toBe(false);
    expect(openingHolds({ ...ready, windowUnseen: true, plan: 'none' })).toBe(false);
  });

  // The normal start is exactly as before: nothing covering the window, every answer is the one before a-openshown.
  it('with nothing covering it, every answer is the one before: no added wait', () => {
    const before = (f: StartFacts) => {
      if (f.plan !== 'plays' || f.ended) return false;
      const screens = f.screensWarming && !f.waitedOut;
      const starting = !f.startWaitedOut && (!f.windowOpened || f.windowWarming || !f.windowFrameReady);
      return screens || starting;
    };
    const flags = [
      'covered',
      'screensWarming',
      'windowOpened',
      'windowFrameReady',
      'windowWarming',
      'waitedOut',
      'startWaitedOut',
      'ended',
    ] as const;
    let checked = 0;
    for (const plan of ['asking', 'none', 'plays'] as const) {
      for (let bits = 0; bits < 1 << flags.length; bits++) {
        const f: StartFacts = { ...covered, plan, windowUnseen: false };
        flags.forEach((name, i) => {
          f[name] = (bits & (1 << i)) !== 0;
        });
        expect(openingHolds(f), JSON.stringify(f)).toBe(before(f));
        // On screen, its photo is prepared at once: never after the hall's screens (the owner, 11 Dec ~23:54).
        expect(openingPrepares(f), JSON.stringify(f)).toBe(true);
        expect(windowMayStart(f), JSON.stringify(f)).toBe(
          f.plan === 'none' || f.ended || (f.plan === 'plays' && f.covered),
        );
        checked += 1;
      }
    }
    expect(checked).toBe(3 * 256);
  });
});
