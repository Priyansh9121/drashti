import { describe, expect, it } from 'vitest';
import type { ShowFrame } from '../frame';
import { ESCAPE, escapeOf, MODULE, shown, TRAINS, turnOf, WHEELS } from './watch-train';

/* The movement of Grand watch is a true one: its wheels touch, turn at the ratios of their teeth, and mesh all day. */

const TURN = 2 * Math.PI;
/** What is left of a number of whole teeth, 0 to 1. */
const part = (v: number): number => ((v % 1) + 1) % 1;
const pairs = TRAINS.flatMap((one, i) => {
  const next = TRAINS[i + 1];
  // Two trains of three wheels, one on each side.
  return next && i % 3 < 2 ? [[one, next] as const] : [];
});
const frame = (left: number, more: Partial<ShowFrame> = {}): ShowFrame => ({
  w: 1920,
  h: 1080,
  numbers: { x: 0, y: 0, w: 1, h: 1 },
  text: 'x',
  was: 'y',
  since: Math.ceil(left / 1000) * 1000 - left,
  left,
  counted: null,
  share: 0.5,
  t: 0,
  past: left > 0 ? null : -left,
  message: false,
  color: null,
  warn: null,
  font: 'serif',
  ...more,
});

describe('the movement of Grand watch', () => {
  it('has four pairs of wheels whose teeth reach into each other', () => {
    expect(pairs).toHaveLength(4);
    for (const [a, b] of pairs) {
      const far = Math.hypot(b.x - a.x, b.y - a.y);
      expect(far).toBeCloseTo(((WHEELS[a.part].teeth + WHEELS[b.part].teeth) / 2) * MODULE, 9);
      // As many teeth of the one go by as of the other, the other way round.
      expect(a.pace * WHEELS[a.part].teeth).toBeCloseTo(-b.pace * WHEELS[b.part].teeth, 9);
    }
  });

  it('has a tooth in a gap where two wheels meet, at every moment', () => {
    for (const sec of [0, 0.4, 7, 59.13, 600, 3661.7])
      for (const [a, b] of pairs) {
        const way = Math.atan2(b.y - a.y, b.x - a.x);
        const tooth = ((way - turnOf(a, sec)) * WHEELS[a.part].teeth) / TURN;
        const gap = ((way + Math.PI - turnOf(b, sec)) * WHEELS[b.part].teeth) / TURN;
        expect(part(tooth + gap + 1e-6)).toBeCloseTo(0.5, 4);
      }
  });

  it('has whole teeth to each spoke, so that a wheel looks the same after every one', () => {
    expect(ESCAPE.teeth % ESCAPE.spokes).toBe(0);
    for (const { teeth, spokes } of Object.values(WHEELS)) expect(teeth % spokes).toBe(0);
  });
});

describe('the escape wheel', () => {
  it('lets half a tooth go with each tick', () => {
    expect((escapeOf(10) - escapeOf(11)) / TURN).toBeCloseTo((6 * 0.5) / ESCAPE.teeth, 9);
  });
});

describe('the hand of the seconds', () => {
  it('goes in ticks, six a second, and is never late', () => {
    const places = new Set<string>();
    for (let left = 60_000; left > 59_000; left -= 1) {
      const at = shown(frame(left));
      expect(at * 1000).toBeGreaterThanOrEqual(left - 167);
      expect(at * 1000).toBeLessThanOrEqual(left + 1);
      places.add(at.toFixed(4));
    }
    // It moves for half of each tick and stands for the other half.
    expect(places.size).toBeLessThan(700);
  });

  it('jumps a whole second at a time in the last ten, and stands between', () => {
    for (let n = 9; n >= 1; n--) {
      expect(shown(frame(n * 1000))).toBeCloseTo(n + 1, 6);
      expect(shown(frame(n * 1000 - 300))).toBe(n);
      expect(shown(frame(n * 1000 - 999))).toBe(n);
    }
    // The sweep hands over to the jumps without a step.
    expect(Math.abs(shown(frame(10_001)) - shown(frame(10_000)))).toBeLessThan(0.01);
  });

  it('comes to twelve at zero, and stays there', () => {
    expect(shown(frame(0))).toBe(1);
    expect(shown(frame(-300))).toBe(0);
    expect(shown(frame(-3200))).toBe(0);
  });

  it('stands on the second that is shown when nothing moves', () => {
    expect(shown(frame(5000, { since: Infinity }))).toBe(5);
    expect(shown(frame(125_000, { since: Infinity }))).toBe(125);
  });

  it('goes round once a minute for a clock, and with the count for a count up', () => {
    const clock = (t: number) => shown(frame(1, { left: null, past: null, t }));
    expect(clock(15_000)).toBeCloseTo(45, 6);
    // It is not set back: the wheels would leap with it.
    expect(clock(75_000)).toBeCloseTo(-15, 6);
    expect(shown(frame(1, { left: null, past: null, counted: 30_000, t: 5 }))).toBeCloseTo(30, 6);
  });
});
