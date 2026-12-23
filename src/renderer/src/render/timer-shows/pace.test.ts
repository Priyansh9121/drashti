import { describe, expect, it } from 'vitest';
import { FULL_PACE, type Pace, paceAfter } from './pace';

/** Frames `gap` ms apart for `ms`; `gap` may say each one's from the pace so far and how many there were. */
function run(pace: Pace, ms: number, gap: number | ((p: Pace, n: number) => number), drawing = 1): Pace {
  let now = pace;
  let n = 0;
  for (let t = 0; t < ms;) {
    const next = typeof gap === 'number' ? gap : gap(now, n);
    now = paceAfter(now, next, now.every === 2 && n % 2 === 1 ? 0 : drawing);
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

  it('stands when half as often is still too slow, for good', () => {
    const stands = run(FULL_PACE, 4000, 60);
    expect(stands.every).toBe(0);
    expect(run(stands, 60_000, 16.7)).toBe(stands);
  });

  it('counts neither the first half second, nor a page that was away', () => {
    expect(run(FULL_PACE, 480, 100).waited).toBeLessThan(600);
    expect(run(run(FULL_PACE, 480, 100), 60_000, 16.7).every).toBe(1);
    // Hidden for a minute, held up for half a second, every second or so.
    let pace = FULL_PACE;
    for (const away of [60_000, 500, 400, 300, 251]) pace = paceAfter(run(pace, 900, 16.7), away, 0);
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
    for (const away of [60_000, 60_000]) twice = paceAfter(twice, away, 0);
    expect(run(twice, 60_000, 16.7).every).toBe(1);
    let pace = FULL_PACE;
    for (let i = 0; i < 40; i++) pace = paceAfter(run(pace, 600, 16.7), 300, 0);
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
