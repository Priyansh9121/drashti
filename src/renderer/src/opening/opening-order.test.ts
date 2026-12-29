import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  afterCoverFrame,
  goesIn,
  openingHolds,
  type StartFacts,
  waitToBeSeen,
  windowMayStart,
} from './opening-order';
import { openingGone } from './opening-gone';
import { OPENING_MS, OPENING_UNSEEN_HOLD_MS } from '../../../shared/wallpapers/opening';

/*
 * The order of Drashti's start under the opening (Session 57, item 6; alpha.33: the photo stands still). The window
 * starts under the photo as soon as that covers it, and the photo stands until the window underneath has opened, and for
 * its whole second.
 */

/** An opening that plays, its first frame drawn, the window underneath not yet open. */
const covered: StartFacts = {
  plan: 'plays',
  covered: true,
  windowOpened: false,
  startWaitedOut: false,
  windowUnseen: false,
  ended: false,
};

describe('the window underneath', () => {
  it('starts at once when no opening plays', () => {
    expect(windowMayStart({ ...covered, plan: 'none', covered: false })).toBe(true);
  });

  it('waits for the main process’s answer, so it never shows before the opening', () => {
    expect(windowMayStart({ ...covered, plan: 'asking', covered: false })).toBe(false);
  });

  it('starts under the opening once that has drawn', () => {
    expect(windowMayStart({ ...covered, covered: false })).toBe(false);
    expect(windowMayStart(covered)).toBe(true);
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

describe('the opening holds', () => {
  it('until the window underneath has opened', () => {
    expect(openingHolds(covered)).toBe(true);
    expect(openingHolds({ ...covered, windowOpened: true })).toBe(false);
  });

  it('for OPENING_START_HOLD_MS at most: then the window comes as it is', () => {
    expect(openingHolds({ ...covered, startWaitedOut: true })).toBe(false);
  });

  it('never once it has ended, nor without an opening', () => {
    expect(openingHolds({ ...covered, ended: true })).toBe(false);
    expect(openingHolds({ ...covered, plan: 'none' })).toBe(false);
    expect(openingHolds({ ...covered, plan: 'asking' })).toBe(false);
  });
});

describe('the LIVE picture’s warm-up (alpha.31)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('begins only once the opening has gone from the window; at once where none is over it', async () => {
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
    expect(begins).toHaveBeenCalledWith(true);
    await expect(openingGone()).resolves.toBe(false);
  });
});

describe('how long the photo stands', () => {
  it('has no end while the opening holds, its photo up or not', () => {
    expect(goesIn(true, null, 5000)).toBeNull();
    expect(goesIn(true, { at: 100, lasts: OPENING_MS }, 5000)).toBeNull();
  });

  it('its whole second from when it was up, whenever the window was ready; at once where that is over', () => {
    expect(goesIn(false, { at: 100, lasts: OPENING_MS }, 100)).toBe(1000);
    expect(goesIn(false, { at: 100, lasts: OPENING_MS }, 700)).toBe(400);
    expect(goesIn(false, { at: 100, lasts: OPENING_MS }, 5000)).toBe(0);
  });

  it('not up yet, it holds the window up 600 ms at most', () => {
    expect(goesIn(false, null, 5000)).toBe(600);
  });
});

/*
 * A window covered from its start (alpha.28, a-openshown; the owner's "select the recommended"): on a Mac with one
 * display, a show screen restored over the whole operator window before that window was ever on screen. A Mac never
 * counts such a window as shown (Electron's 'show' follows its occlusion), and Chromium left the opening sound's element
 * in it at readyState 0 although Main answered its request (CI's Mac, P10: rc1, rc3, rc6). So the opening waits for
 * the window to be on screen before it prepares its photo and sound: OPENING_UNSEEN_HOLD_MS at most.
 */
describe('a window covered from its start (a Mac, one display, a show screen restored over it)', () => {
  const ready = { ...covered, windowOpened: true };

  it('holds until the window is on screen, past the window’s own limit too', () => {
    expect(openingHolds({ ...ready, windowUnseen: true })).toBe(true);
    expect(openingHolds({ ...ready, windowUnseen: true, startWaitedOut: true })).toBe(true);
    expect(openingHolds({ ...ready, windowUnseen: false })).toBe(false);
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
      expect(openingHolds({ ...ready, windowUnseen: false })).toBe(false);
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
});
