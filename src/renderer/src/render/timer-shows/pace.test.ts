import { describe, expect, it } from 'vitest';
import { FULL_PACE, type Pace, paceAfter } from './pace';

/**
 * Frames `gap` ms apart for `ms`; `gap` may say each one's from the pace so far and how many there were. `large`: it would
 * be smaller drawn small, as one over the whole of a hall's screen is, and a corner's is not.
 */
function run(
  pace: Pace,
  ms: number,
  gap: number | ((p: Pace, n: number) => number),
  drawing = 1,
  large = false,
): Pace {
  let now = pace;
  let n = 0;
  for (let t = 0; t < ms;) {
    const next = typeof gap === 'number' ? gap : gap(now, n);
    now = paceAfter(now, next, now.every === 2 && n % 2 === 1 ? 0 : drawing, large && !now.small);
    t += next;
    n++;
  }
  return now;
}

describe('how often an animated timer is drawn', () => {
  it('every frame while the page keeps up, at 60, 50 or 120 pictures a second', () => {
    for (const gap of [16.7, 20, 8.3]) expect(run(FULL_PACE, 60_000, gap).every).toBe(1);
  });

  it('half as often once a second of frames came slowly, and it stays so', () => {
    // Slow while all of it is drawn, quick in the frames without it.
    const slow = (p: Pace, n: number) => (p.every === 2 && n % 2 === 1 ? 16.7 : 30);
    const soon = run(FULL_PACE, 1400, slow);
    expect(soon.every).toBe(1);
    const then = run(FULL_PACE, 1700, slow);
    expect(then.every).toBe(2);
    expect(run(then, 60_000, slow).every).toBe(2);
    // Quick again for good: no going back and forth.
    expect(run(then, 60_000, 16.7).every).toBe(2);
  });

  it('stands when half as often is still too slow, and is tried again after a minute, as often as before', () => {
    const stands = run(FULL_PACE, 4000, 60);
    expect(stands.every).toBe(0);
    expect(run(stands, 55_000, 16.7).every).toBe(0);
    // What held the page is over: it moves again, and goes on so.
    expect(run(stands, 63_000, 16.7).every).toBe(2);
    expect(run(stands, 600_000, 16.7).every).toBe(2);
  });

  it('is tried half as often each time on a computer that cannot draw it, and for two seconds at the most', () => {
    // Every frame that has any of it takes as long as this.
    for (const slow of [60, 400]) {
      let pace = run(FULL_PACE, 5000, slow);
      expect(pace.every, String(slow)).toBe(0);
      const tries: number[] = [];
      let moved = 0;
      for (let t = 0; t < 32 * 60_000;) {
        const was = pace.every;
        const gap = was === 0 ? 16.7 : slow;
        pace = paceAfter(pace, gap, 1, false);
        if (was === 0 && pace.every > 0) tries.push(Math.round(t / 60_000));
        if (was > 0) moved += gap;
        t += gap;
      }
      expect(tries, String(slow)).toEqual([1, 3, 7, 15, 31]);
      expect(moved / tries.length, String(slow)).toBeLessThan(2000);
    }
  });

  it('moves again on every frame, small, a minute after a heavy slide held the page three times', () => {
    let pace = run(FULL_PACE, 5000, 16.7, 1, true);
    for (const gap of [600, 600, 600]) pace = paceAfter(pace, gap, 1, true);
    expect(pace).toMatchObject({ every: 0, small: true });
    expect(run(pace, 62_000, 16.7)).toMatchObject({ every: 1, small: true });
  });

  it('counts neither the first half second, nor a page that was away', () => {
    expect(run(FULL_PACE, 480, 100).waited).toBeLessThan(600);
    expect(run(run(FULL_PACE, 480, 100), 60_000, 16.7).every).toBe(1);
    // Hidden for a minute, held up for half a second, every second or so.
    let pace = FULL_PACE;
    for (const away of [60_000, 500, 400, 300, 251]) pace = paceAfter(run(pace, 900, 16.7), away, 0, false);
    expect(pace).toEqual({ ...FULL_PACE, held: 0 });
  });

  it('stands within two seconds where every frame takes a quarter of a second or more, whatever is drawn', () => {
    for (const gap of [251, 260, 300, 600])
      for (const drawing of [0, 1, gap]) {
        expect(run(FULL_PACE, 750, gap, drawing).every, `${String(gap)} ms, soon`).toBe(1);
        expect(run(FULL_PACE, 1300, gap, drawing).every, `${String(gap)} ms`).toBe(0);
      }
    // At half the pace every other frame is quick: it is as slow all the same.
    const half = run(FULL_PACE, 1700, 30);
    expect(half.every).toBe(2);
    expect(run(half, 2000, (_, n) => (n % 2 === 1 ? 16.7 : 400)).every).toBe(0);
  });

  it('is not slow for being held up twice, nor now and then with half a second of its usual frames between', () => {
    let twice = run(FULL_PACE, 900, 16.7);
    for (const away of [60_000, 60_000]) twice = paceAfter(twice, away, 0, true);
    expect(run(twice, 60_000, 16.7).every).toBe(1);
    let pace = FULL_PACE;
    for (let i = 0; i < 40; i++) pace = paceAfter(run(pace, 600, 16.7), 300, 0, true);
    expect(pace.every).toBe(1);
  });

  it('is drawn every frame again on a screen of 30 pictures a second, where nothing is won by less, and is asked no more', () => {
    const first = run(FULL_PACE, 1700, 33.3);
    expect(first.every).toBe(2);
    const seen = run(first, 1700, 33.3);
    expect(seen).toMatchObject({ every: 1, slowScreen: true });
    expect(run(seen, 60_000, 33.3).every).toBe(1);
    // It gives way all the same when it gets much slower there.
    expect(run(seen, 1700, 66.7).every).toBe(2);
    expect(run(seen, 4000, 66.7).every).toBe(0);
  });

  it('gives way to its own drawing’s cost too, whatever the frames do', () => {
    expect(run(FULL_PACE, 1700, 16.7, 14).every).toBe(2);
    expect(run(FULL_PACE, 4000, 16.7, 14).every).toBe(2);
    expect(run(FULL_PACE, 4000, 16.7, 30).every).toBe(0);
  });
});

describe('how large an animated timer is drawn', () => {
  /** A drawing that costs `full` ms at its full size and 2.1 times less small, on a screen of 60 pictures a second. */
  const costs = (full: number) => (p: Pace, n: number) =>
    p.every === 0 || (p.every === 2 && n % 2 === 1) ? 16.7 : Math.max(16.7, p.small ? full / 2.1 : full);
  const large = (ms: number, gap: number | ((p: Pace, n: number) => number), drawing = 1, from = FULL_PACE) =>
    run(from, ms, gap, drawing, true);

  it('is its full size while the page keeps up', () => {
    for (const gap of [16.7, 20, 8.3]) expect(large(60_000, gap)).toMatchObject({ every: 1, small: false });
  });

  it('smaller first on a slow page, within two seconds, and every frame of it where that is enough', () => {
    expect(large(1400, costs(30))).toMatchObject({ every: 1, small: false });
    expect(large(2100, costs(30))).toMatchObject({ every: 1, small: true });
    expect(large(60_000, costs(30))).toMatchObject({ every: 1, small: true });
  });

  it('then half as often, and only then does it stand', () => {
    const seen: string[] = [];
    let pace = FULL_PACE;
    for (let t = 0; t < 8000; t += 80) {
      pace = large(80, costs(200), 1, pace);
      const now = `${pace.small ? 'small' : 'full'} ${String(pace.every)}`;
      if (seen.at(-1) !== now) seen.push(now);
    }
    expect(seen).toEqual(['full 1', 'small 1', 'small 2', 'small 0']);
    expect(large(60_000, costs(60))).toMatchObject({ every: 2, small: true });
  });

  it('never grows again, however quick the page is then', () => {
    for (const pace of [large(2100, costs(30)), large(4000, costs(60))]) {
      expect(pace.small).toBe(true);
      expect(large(60_000, 8.3, 0, pace)).toMatchObject({ every: pace.every, small: true });
    }
    // One that stood moves again (above), as small as it was.
    const stands = large(9000, costs(400));
    expect(stands).toMatchObject({ every: 0, small: true });
    expect(large(120_000, 8.3, 0, stands)).toMatchObject({ every: 1, small: true });
  });

  it('keeps its size and every frame on a screen of 30 pictures a second, where nothing is won', () => {
    expect(large(60_000, 33.3)).toMatchObject({ every: 1, small: false, slowScreen: true });
    // Much slower there, it is smaller first too.
    expect(large(1700, 66.7, 1, large(3000, 33.3))).toMatchObject({ every: 1, small: true });
  });

  it('smaller at once for its own drawing’s cost, whatever the frames do', () => {
    expect(large(1700, 16.7, 14)).toMatchObject({ every: 1, small: true });
  });

  it('stands small where every frame takes a quarter of a second or more, with no time lost', () => {
    expect(large(1300, 300)).toMatchObject({ every: 0, small: true });
  });

  it('small from the start, as without a graphics chip, it gives way in its pace alone', () => {
    const start = { ...FULL_PACE, small: true };
    expect(large(60_000, 16.7, 1, start)).toMatchObject({ every: 1, small: true });
    expect(large(1700, 60, 1, start)).toMatchObject({ every: 2, small: true });
  });
});
