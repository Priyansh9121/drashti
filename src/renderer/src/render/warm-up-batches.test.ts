import { describe, expect, it, vi } from 'vitest';
import { inFrames, WARM_PAINT_BATCH } from './WarmUp';

const source = Object.values(
  import.meta.glob<string>('./WarmUp.tsx', { query: '?raw', import: 'default', eager: true }),
).join('');

/*
 * A hall screen's and the stream page's warm-up paints its scenes, and turns them part-way, a batch a frame (sc-a11y-2,
 * the lead's F1): all of them in one frame, the GPU process drew no other window for up to a second (the operator window
 * included) while an output opened and went live with a video (tests/e2e/ui29-freeze-probe.spec.ts).
 */

/** Frames a test hands out one at a time: `next()` runs the frame asked for, if any. */
function frames() {
  const asked: { handle: number; tick: () => void }[] = [];
  const cancelled: number[] = [];
  let handle = 0;
  return {
    asked,
    cancelled,
    frame: (tick: () => void) => {
      handle += 1;
      asked.push({ handle, tick });
      return handle;
    },
    cancel: (h: number) => {
      cancelled.push(h);
      const at = asked.findIndex((a) => a.handle === h);
      if (at >= 0) asked.splice(at, 1);
    },
    next() {
      asked.shift()?.tick();
    },
  };
}

describe('a hall screen’s warm-up painted a batch a frame (F1)', () => {
  it('a batch is far fewer scenes than the ~230 that made one frame hold the GPU for a second, and at least one', () => {
    expect(WARM_PAINT_BATCH).toBeGreaterThanOrEqual(1);
    expect(WARM_PAINT_BATCH).toBeLessThanOrEqual(40);
  });

  it('nothing before its first frame; then a batch a frame, in order, then done once', () => {
    const page = frames();
    const put: number[] = [];
    const done = vi.fn();
    inFrames({ total: 10, size: 4, put: (n) => put.push(n), done, wanted: () => true, ...page });
    expect(put).toEqual([]);
    page.next();
    expect(put).toEqual([4]);
    expect(done).not.toHaveBeenCalled();
    page.next();
    expect(put).toEqual([4, 8]);
    page.next();
    expect(put).toEqual([4, 8, 10]);
    expect(done).toHaveBeenCalledTimes(1);
    expect(page.asked).toHaveLength(0);
  });

  it('all of them in one batch when they are fewer than it; a size under one is one', () => {
    const one = frames();
    const put: number[] = [];
    inFrames({ total: 3, size: 24, put: (n) => put.push(n), done: vi.fn(), wanted: () => true, ...one });
    one.next();
    expect(put).toEqual([3]);
    const small = frames();
    const each: number[] = [];
    inFrames({ total: 2, size: 0, put: (n) => each.push(n), done: vi.fn(), wanted: () => true, ...small });
    small.next();
    small.next();
    expect(each).toEqual([1, 2]);
  });

  it('once it should go sooner (half its cap gone, a slow computer), each batch is twice the last: never all in one', () => {
    const page = frames();
    const put: number[] = [];
    const done = vi.fn();
    let late = false;
    inFrames({
      total: 200,
      size: 12,
      put: (n) => put.push(n),
      done,
      wanted: () => true,
      sooner: () => late,
      ...page,
    });
    page.next();
    page.next();
    expect(put).toEqual([12, 24]);
    late = true;
    for (let i = 0; i < 6; i++) page.next();
    expect(put).toEqual([12, 24, 36, 60, 108, 200]);
    expect(done).toHaveBeenCalledTimes(1);
    expect(page.asked).toHaveLength(0);
  });

  it('only a hall screen’s and the stream page’s are batched: never the LIVE picture’s (E188’s own), nor at its cap', () => {
    expect(source).toContain(
      "const painting = page !== 'live' && !hurry && step.phase === 'before' && painted < scenes.length;",
    );
    expect(source).toContain(
      "const turningHere = page !== 'live' && !hurry && step.phase === 'during' && turnedHere < scenes.length;",
    );
    // Both go sooner after half the cap (sc-warm-2's guard): never a hurry of their own, nor all in one frame.
    expect(source.match(/sooner: batchedLong,/gu)).toHaveLength(2);
    expect(source).toContain(
      'const batchedLong = useCallback(() => lengthClock() - began.current >= CAP_MS / 2, []);',
    );
  });

  it('stopped, it makes nothing more and lets its frame go', () => {
    const page = frames();
    const put: number[] = [];
    const done = vi.fn();
    const stop = inFrames({ total: 10, size: 4, put: (n) => put.push(n), done, wanted: () => true, ...page });
    page.next();
    const waiting = page.asked[0]?.handle;
    stop();
    expect(page.cancelled).toEqual([waiting]);
    page.next();
    expect(put).toEqual([4]);
    expect(done).not.toHaveBeenCalled();
  });

  it('nothing made once it is no longer wanted (the warm-up over), nor done after a batch that ended it', () => {
    const page = frames();
    const put: number[] = [];
    const done = vi.fn();
    let wanted = true;
    inFrames({
      total: 4,
      size: 4,
      put: (n) => {
        put.push(n);
        wanted = false;
      },
      done,
      wanted: () => wanted,
      ...page,
    });
    page.next();
    expect(put).toEqual([4]);
    expect(done).not.toHaveBeenCalled();
    const later = frames();
    const none: number[] = [];
    inFrames({ total: 8, size: 4, put: (n) => none.push(n), done, wanted: () => false, ...later });
    later.next();
    expect(none).toEqual([]);
    expect(later.asked).toHaveLength(0);
  });
});
