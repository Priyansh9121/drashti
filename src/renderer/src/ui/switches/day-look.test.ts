import { describe, expect, it } from 'vitest';
import { beadStand, between, dayLook, standAt, type Stand } from './day-look';

/* The sun switch's drawing, worked out from where its knob stands (day-look.ts). */

const shown = (stand: Stand, part: string) => Number(dayLook(stand)[part]?.opacity ?? 1);
const sized = (stand: Stand, part: string) =>
  Number(/scale\(([\d.]+)\)/u.exec(dayLook(stand)[part]?.transform ?? '')?.[1]);
/** Where the shadow's edge is on the line it comes along: 0 through the middle of the disc, 14.1 at its rim. */
function shadow(stand: Stand): number {
  const [x = 0, y = 0] = (
    /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/u.exec(dayLook(stand)['bite']?.transform ?? '') ?? []
  )
    .slice(1)
    .map(Number);
  return Math.hypot(x, y) - sized(stand, 'bite');
}

describe('the sun switch', () => {
  it('shows one sign at each stop: the sun over its line, the sun, half light and half dark, the moon', () => {
    const [sunrise, day, dusk, night] = [0, 1, 2, 3].map(standAt) as [Stand, Stand, Stand, Stand];
    expect([sunrise, day, dusk, night].map((at) => shown(at, 'line'))).toEqual([1, 0, 0, 0]);
    expect([sunrise, day, dusk, night].map((at) => shown(at, 'rays'))).toEqual([1, 1, 0, 0]);
    expect([sunrise, day, dusk, night].map((at) => shown(at, 'disc'))).toEqual([1, 1, 1, 0]);
    // The evening's light is on the way only.
    expect([sunrise, day, dusk, night].map((at) => shown(at, 'evening'))).toEqual([0, 0, 0, 0]);
    expect(shown(standAt(1.5), 'evening')).toBe(1);
    // Half light, half dark: the dark's edge runs through the middle.
    expect(shadow(dusk)).toBeCloseTo(0, 1);
  });

  it('goes from day to night as the moon does, full, half, crescent: never a dark disc with rays or a ring round it', () => {
    let before = shadow(standAt(0));
    for (let i = 0; i <= 300; i++) {
      const at = standAt(i / 100);
      // The light is never faded, and is as large as the dark behind it, but for a thin rim.
      expect(shown(at, 'light')).toBe(1);
      const [light, dark] = [sized(at, 'light') * 14.1, sized(at, 'disc') * 14.7];
      expect(light / dark).toBeGreaterThan(0.87);
      // The shadow only grows, from off the disc to the half at dusk, and on to the crescent.
      const now = shadow(at);
      expect(now, `at ${String(i / 100)}`).toBeLessThanOrEqual(before + 0.02);
      before = now;
      // As long as there are rays, or before dusk is near, all of the disc is lit; by the ring's coming some is dark.
      if (i <= 140 || shown(at, 'rays') > 0) expect(now).toBeGreaterThan(14.1);
      if (shown(at, 'ring') > 0) expect(now).toBeLessThan(15);
      // At least the half of it is lit until dusk, and a crescent at the end.
      expect(now).toBeGreaterThan(i <= 200 ? -0.1 : -14.1);
    }
  });

  it('hides the sign of the stop the knob is on, and no other', () => {
    for (const stop of [0, 1, 2, 3])
      expect([0, 1, 2, 3].map((i) => shown(standAt(stop), `far${String(i)}`))).toEqual(
        [0, 1, 2, 3].map((i) => (i === stop ? 0 : 1)),
      );
  });

  it('with another colour chosen lights no stop: a bead, no knob, all four signs', () => {
    for (const dark of [true, false]) {
      const bead = beadStand(dark);
      expect(shown(bead, 'knob')).toBe(0);
      expect(shown(bead, 'bead')).toBe(1);
      expect(shown(bead, 'panes')).toBe(0);
      expect(shown(bead, 'plain')).toBe(1);
      expect([0, 1, 2, 3].map((i) => shown(bead, `far${String(i)}`))).toEqual([1, 1, 1, 1]);
    }
  });

  it('is one drawing at every place between, in steps too small to see jump', () => {
    const ways: [Stand, Stand][] = [
      [standAt(0), standAt(3)],
      [standAt(3), standAt(1)],
      [beadStand(true), standAt(2)],
    ];
    for (const [from, to] of ways) {
      expect(dayLook(between(from, to, 0))).toEqual(dayLook({ ...from, sign: between(from, to, 0).sign }));
      expect(dayLook(between(from, to, 1))).toEqual(dayLook(to));
      let before = dayLook(between(from, to, 0));
      for (let i = 1; i <= 300; i++) {
        const now = dayLook(between(from, to, i / 300));
        for (const [part, look] of Object.entries(now)) {
          expect(
            Object.keys(look).filter((name) => !['opacity', 'transform', 'color'].includes(name)),
          ).toEqual([]);
          expect(JSON.stringify(look)).not.toMatch(/NaN|Infinity|undefined/u);
          if (look.opacity === undefined) continue;
          expect(
            Math.abs(Number(look.opacity) - Number(before[part]?.opacity)),
            `${part} at ${String(i)}`,
          ).toBeLessThan(0.3);
        }
        before = now;
      }
    }
  });
});
