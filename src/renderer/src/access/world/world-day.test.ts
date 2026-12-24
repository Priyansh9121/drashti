import { describe, expect, it } from 'vitest';
import { sunSeen } from './world-air';
import { cameraOf, DAY_S, momentAt, onPicture, orbitOf, sunAngle, sunOf, TURN_S } from './world-day';

const times = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) }, (_, i) => from + i * step);
/** The windows the page is seen in: its own size, the size before it, and as large as somebody may make it. */
const WINDOWS = [
  [960, 612],
  [760, 572],
  [1440, 872],
] as const;

describe('a day of the sun', () => {
  it('takes a minute, and the next one begins where it ended', () => {
    expect(DAY_S).toBe(60);
    for (const t of times(0, DAY_S, 0.5)) expect(sunAngle(t + DAY_S)).toBeCloseTo(sunAngle(t) - 360, 8);
    expect(sunAngle(DAY_S - 1e-6)).toBeCloseTo(sunAngle(DAY_S), 4);
  });
  it('never turns back, and never leaps', () => {
    for (const t of times(0, 2 * DAY_S, 1 / 30)) {
      const on = sunAngle(t) - sunAngle(t + 1 / 30);
      expect(on, `at ${t.toFixed(2)} s`).toBeGreaterThan(0);
      expect(on, `at ${t.toFixed(2)} s`).toBeLessThan(1.8);
    }
  });
  it('brings ground, clouds and light on without a jump, over a whole turn of the Earth and into the next', () => {
    const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
    for (const t of times(0, TURN_S + DAY_S, 1 / 10)) {
      const a = momentAt(sunAngle(t), t),
        b = momentAt(sunAngle(t + 1 / 10), t + 1 / 10);
      expect(apart(a.turn, b.turn)).toBeLessThan(0.0005);
      expect(apart(a.clouds, b.clouds)).toBeLessThan(0.0005);
      expect(Math.abs(a.exposure - b.exposure)).toBeLessThan(0.1);
      expect(Math.abs(a.stars - b.stars)).toBeLessThan(0.08);
    }
  });
});

describe('the sunrise', () => {
  it('stands clear of the card, which has the right half of the window', () => {
    for (const [width, height] of WINDOWS)
      for (const t of times(0, 14, 0.25)) {
        const at = onPicture(sunOf(sunAngle(t)), cameraOf(orbitOf(width, height)));
        const across = 0.5 + (0.5 * (at?.[0] ?? 0) * height) / width;
        expect(across, `${String(width)} wide, ${String(t)} s`).toBeGreaterThan(0.1);
        expect(across, `${String(width)} wide, ${String(t)} s`).toBeLessThan(0.45);
      }
  });
  it('is the first thing seen: the sun breaks over the edge as the page opens, and is clear of it in seven seconds', () => {
    const { height } = orbitOf(960, 612);
    const red = (t: number) => sunSeen(height, sunOf(sunAngle(t)))[0];
    expect(red(DAY_S - 3)).toBe(0);
    expect(red(0)).toBeGreaterThan(0.02);
    expect(red(0)).toBeLessThan(0.9);
    expect(red(7)).toBeGreaterThan(0.95);
  });
  it('leaves it mostly dark for five seconds of the minute at most', () => {
    // From the sun's last light on what lies under us to its first blue in the air before us.
    const dark = times(0, DAY_S, 0.05).filter((t) => sunAngle(t) < -96 && sunAngle(t) > 136 - 360);
    expect(dark.length * 0.05).toBeLessThanOrEqual(5);
  });
});

it('finds no place on the picture for what is behind us', () => {
  const camera = cameraOf(orbitOf(960, 612));
  expect(onPicture(camera.ahead, camera)?.map((x) => Math.abs(x) < 1e-9)).toEqual([true, true]);
  expect(onPicture([-camera.ahead[0], -camera.ahead[1], -camera.ahead[2]], camera)).toBeNull();
});
