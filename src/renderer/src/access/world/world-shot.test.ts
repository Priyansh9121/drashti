import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cameraOf, onPicture, sunAngle } from './world-day';
import { ARRIVAL_S, ARRIVAL_SUN, shotOf, type Playing } from './world-shot';

const playing = (o: Partial<Playing> = {}): Playing => ({
  seconds: 3,
  asking: 0,
  wrong: 0,
  arriving: null,
  ended: false,
  lean: [0, 0],
  ...o,
});
const shot = (o: Partial<Playing> = {}, width = 960, height = 612) => shotOf(playing(o), width, height);
const strength = (seconds: number) => shot({ seconds }).flashes[0]?.[2] ?? 0;

it('draws the same picture for the same moment', () => {
  for (const seconds of [0, 9, 27, 51.42, 121.6]) expect(shot({ seconds })).toEqual(shot({ seconds }));
});

it('leans after the pointer by eight points of the window at most, stars and all', () => {
  for (const [width, height] of [
    [960, 612],
    [760, 572],
    [1440, 872],
  ] as const) {
    const calm = shot({}, width, height);
    const far = cameraOf(calm.orbit).ahead;
    for (const lean of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const) {
      const leant = shot({ lean }, width, height);
      const at = onPicture(far, cameraOf(leant.orbit)) ?? [9, 9];
      const earth = (Math.hypot(at[0], at[1]) * height) / 2;
      // The nearest stars move by three times this angle besides (world-shaders.ts stars).
      const stars = (3 * Math.hypot(leant.lean[0], leant.lean[1]) * height) / (2 * calm.orbit.lens);
      expect(earth).toBeGreaterThan(2);
      expect(earth + stars).toBeLessThanOrEqual(8.05);
    }
  }
});

describe('lightning', () => {
  const step = 1 / 60;
  const lit: number[] = [];
  let before = 0;
  for (let t = 0; t < 240; t += step) {
    const now = strength(t);
    if (now > 0.05 && before <= 0.05) lit.push(t);
    before = now;
  }
  it('comes now and then, never more than twice within a second', () => {
    expect(lit.length).toBeGreaterThan(3);
    for (const t of lit) expect(lit.filter((x) => x >= t && x < t + 1).length).toBeLessThanOrEqual(2);
  });
  it('never comes by day, nor once access has ended', () => {
    for (let t = 14; t < 46; t += 0.05) expect(strength(t)).toBe(0);
    for (const seconds of lit) expect(shot({ seconds: seconds + 0.06, ended: true }).flashes).toEqual([]);
  });
});

describe('the moods', () => {
  it('dim the edge after a refusal, and shake nothing', () => {
    const calm = shot(),
      wrong = shot({ wrong: 1 });
    expect(wrong.air).toBeLessThan(calm.air * 0.5);
    expect(wrong.exposure).toBeLessThan(calm.exposure);
    expect({ ...wrong, air: calm.air, exposure: calm.exposure }).toEqual(calm);
  });
  it('light the ring only while the list is asked', () => {
    expect(shot().ring[1]).toBe(0);
    expect(shot({ asking: 1 }).ring[1]).toBe(1);
  });
  it('stand still in a dim night once access has ended', () => {
    const ended = shot({ seconds: 3, ended: true });
    expect(shot({ seconds: 27, ended: true })).toEqual(ended);
    expect(ended.exposure).toBeLessThan(shot({ seconds: 55 }).exposure);
    expect(ended.meteor).toBeNull();
  });
});

describe('the arrival', () => {
  const from = [0, 9, 27, 45, 55, 63];
  const arriving = (seconds: number, s: number) =>
    shot({ seconds, arriving: { s, from: sunAngle(seconds) } });
  it('begins from the picture that stood there', () => {
    for (const seconds of from) {
      const begun = arriving(seconds, 0);
      expect(begun.arrival[2]).toBe(0);
      expect(begun.orbit).toEqual(shot({ seconds }).orbit);
      expect(begun.sun).toEqual(shot({ seconds }).sun);
    }
  });
  it('never shows two suns: the one at the edge goes on from where it stands, or a new one comes alone', () => {
    for (const seconds of from)
      for (const s of [0.1, 0.4, 0.8, ARRIVAL_S, 2.5, 4]) {
        const now = arriving(seconds, s);
        const at = onPicture(now.sun, cameraOf(now.orbit));
        if (now.ownSun) {
          expect(now.arrival[0]).toBeCloseTo(at?.[0] ?? 9, 6);
          expect(now.arrival[1]).toBeCloseTo(at?.[1] ?? 9, 6);
        }
      }
    expect(arriving(3, 0.4).ownSun).toBe(true);
    expect(arriving(27, 0.4).ownSun).toBe(false);
  });
  it('is a hint while the tick is drawn, then fills the window without turning back, from any hour', () => {
    // Drashti's own window waits for it, 1.2 s after the yes at most, which the page hears 0.1 s late.
    expect(ARRIVAL_S).toBeLessThanOrEqual(1);
    for (const seconds of from) {
      expect(arriving(seconds, 0.3).arrival[2]).toBeGreaterThan(0);
      expect(arriving(seconds, 0.3).arrival[2]).toBeLessThan(0.12);
      let last = 0;
      for (let s = 0; s <= ARRIVAL_S; s += 0.02) {
        const now = arriving(seconds, s).arrival[2];
        expect(now).toBeGreaterThanOrEqual(last);
        last = now;
      }
      const end = arriving(seconds, ARRIVAL_S);
      expect(end.arrival[2]).toBe(1);
      const noon = shot({ arriving: { s: ARRIVAL_S, from: ARRIVAL_SUN } });
      end.sun.forEach((x, i) => {
        expect(x).toBeCloseTo(noon.sun[i] ?? 9, 6);
      });
      expect(end.orbit.height).toBeGreaterThan(shot().orbit.height);
    }
  });
  it('then stays at its height until the window goes, and never looks stopped: the sun goes on up, ever so slowly', () => {
    const [, begins] = arriving(3, ARRIVAL_S).arrival;
    let last = begins;
    for (let s = ARRIVAL_S; s <= ARRIVAL_S + 3; s += 1 / 30) {
      const [, up, light] = arriving(3, s).arrival;
      expect(light).toBe(1);
      expect(up).toBeGreaterThanOrEqual(last);
      // Less than half a point of the window from one picture to the next.
      expect(((up - last) * 612) / 2).toBeLessThan(0.5);
      last = up;
    }
    expect(((last - begins) * 612) / 2).toBeGreaterThan(8);
  });
});

it('keeps its pictures small: the still under 60 KB, all of them under 2 MB', () => {
  const size = (name: string) => statSync(join(__dirname, 'pictures', `${name}.webp`)).size;
  expect(size('still')).toBeLessThanOrEqual(60 * 1024);
  const all = ['still', 'land', 'lights', 'clouds'].reduce((sum, name) => sum + size(name), 0);
  expect(all).toBeLessThanOrEqual(2 * 1024 * 1024);
});

it('is a chunk of its own: the card never waits for the world', () => {
  const page = readFileSync(join(__dirname, '..', 'AccessWorld.tsx'), 'utf8');
  expect(page).toContain("import('./world/world-play')");
  expect(page.match(/^import (?!type\b).*\.\/world\/(?!pictures\/still)/mu)).toBeNull();
});
