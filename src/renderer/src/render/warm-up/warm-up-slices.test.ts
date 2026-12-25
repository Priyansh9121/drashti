import { afterEach, describe, expect, it, vi } from 'vitest';
import { atIdleMoments, nextWarmSlice, SLICE_MOST, SLICE_TARGET_MS, WARM_UP_SLICE_WAIT_MS } from './WarmUp';

/*
 * The LIVE picture's warm-up drawing comes in at idle moments, a few scenes at a time (sc-warm, E188): each slice as
 * many scenes as took about SLICE_TARGET_MS the time before, so a slower computer puts fewer in at a time.
 */
describe('how many warm-up scenes the next slice puts in (E188)', () => {
  it('starts small and grows while slices are quick, never past its most', () => {
    expect(nextWarmSlice(1, 1)).toBe(2);
    expect(nextWarmSlice(2, SLICE_TARGET_MS / 2)).toBe(4);
    expect(nextWarmSlice(SLICE_MOST, 0.5)).toBe(SLICE_MOST);
    expect(nextWarmSlice(SLICE_MOST - 1, 0.5)).toBe(SLICE_MOST);
  });

  it('keeps its size while a slice takes about the aim', () => {
    expect(nextWarmSlice(4, SLICE_TARGET_MS)).toBe(4);
    expect(nextWarmSlice(4, SLICE_TARGET_MS * 0.75)).toBe(4);
  });

  it('shrinks in proportion when a slice took longer, one scene at the least', () => {
    expect(nextWarmSlice(8, SLICE_TARGET_MS * 2)).toBe(4);
    expect(nextWarmSlice(4, SLICE_TARGET_MS * 3)).toBe(1);
    expect(nextWarmSlice(1, 500)).toBe(1);
  });

  it('reads a length it could not measure as quick, and a size below one as one', () => {
    expect(nextWarmSlice(3, Number.NaN)).toBe(6);
    expect(nextWarmSlice(3, 0)).toBe(6);
    expect(nextWarmSlice(0, SLICE_TARGET_MS)).toBe(1);
  });

  it('waits a short while at most for an idle moment, well inside the warm-up’s own limit', () => {
    expect(WARM_UP_SLICE_WAIT_MS).toBeGreaterThan(0);
    expect(WARM_UP_SLICE_WAIT_MS).toBeLessThanOrEqual(200);
  });
});

/** The page's idle moments, by hand: each asked for is kept until `idle` gives it one (time left, or timed out). */
function idleMoments() {
  const asked: { callback: IdleRequestCallback; timeout: number | undefined; handle: number }[] = [];
  const cancelled: number[] = [];
  let handles = 0;
  vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback, options?: IdleRequestOptions) => {
    handles += 1;
    asked.push({ callback, timeout: options?.timeout, handle: handles });
    return handles;
  });
  vi.stubGlobal('cancelIdleCallback', (handle: number) => {
    cancelled.push(handle);
  });
  return {
    asked,
    cancelled,
    /** The next idle moment: `left` ms in it (0: it only came as it timed out). */
    idle(left: number) {
      const next = asked.shift();
      if (!next) throw new Error('no idle moment asked for');
      next.callback({ didTimeout: left === 0, timeRemaining: () => left });
    },
  };
}

describe('the warm-up’s drawing made at idle moments (E188)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('a slice at a moment that only came as it timed out, each slice bigger while they are quick, in order, then done once', () => {
    const page = idleMoments();
    const put: number[] = [];
    const done = vi.fn();
    atIdleMoments({ total: 40, put: (n) => put.push(n), done, wanted: () => true });
    expect(page.asked[0]?.timeout).toBe(WARM_UP_SLICE_WAIT_MS);
    expect(put).toEqual([]);
    for (let moment = 0; moment < 6; moment++) page.idle(0);
    expect(put).toEqual([1, 3, 7, 15, 31, 40]);
    expect(done).toHaveBeenCalledTimes(1);
    expect(page.asked).toHaveLength(0);
  });

  it('as many slices as fit in an idle moment with time left in it', () => {
    const page = idleMoments();
    const put: number[] = [];
    const done = vi.fn();
    atIdleMoments({ total: 12, put: (n) => put.push(n), done, wanted: () => true });
    page.idle(SLICE_TARGET_MS * 4);
    expect(put).toEqual([1, 3, 7, 12]);
    expect(done).toHaveBeenCalledTimes(1);
    expect(page.asked).toHaveLength(0);
  });

  it('one slice when too little of the moment is left for another', () => {
    const page = idleMoments();
    const put: number[] = [];
    atIdleMoments({ total: 12, put: (n) => put.push(n), done: vi.fn(), wanted: () => true });
    page.idle(SLICE_TARGET_MS);
    expect(put).toEqual([1]);
    expect(page.asked).toHaveLength(1);
  });

  it('stopped, it makes nothing more and lets its idle moment go', () => {
    const page = idleMoments();
    const put: number[] = [];
    const done = vi.fn();
    const stop = atIdleMoments({ total: 12, put: (n) => put.push(n), done, wanted: () => true });
    page.idle(0);
    const waiting = page.asked[0]?.handle;
    stop();
    expect(page.cancelled).toEqual([waiting]);
    page.idle(SLICE_TARGET_MS * 4);
    expect(put).toEqual([1]);
    expect(done).not.toHaveBeenCalled();
  });

  it('nothing made once it is no longer wanted (the warm-up over)', () => {
    const page = idleMoments();
    const put: number[] = [];
    const done = vi.fn();
    let wanted = true;
    atIdleMoments({ total: 12, put: (n) => put.push(n), done, wanted: () => wanted });
    page.idle(0);
    wanted = false;
    page.idle(SLICE_TARGET_MS * 4);
    expect(put).toEqual([1]);
    expect(done).not.toHaveBeenCalled();
    expect(page.asked).toHaveLength(0);
  });

  it('a slice that ends the warm-up as it goes in (a scene of it that failed as it drew) is its last: not done after it', () => {
    const page = idleMoments();
    const put: number[] = [];
    const done = vi.fn();
    let wanted = true;
    atIdleMoments({
      total: 3,
      put: (n) => {
        put.push(n);
        // Its last slice fails as it draws: the warm-up ends there (warm-up.spec:1022).
        if (n === 3) wanted = false;
      },
      done,
      wanted: () => wanted,
    });
    page.idle(SLICE_TARGET_MS * 4);
    expect(put).toEqual([1, 3]);
    expect(done).not.toHaveBeenCalled();
    expect(page.asked).toHaveLength(0);
  });
});
