import { describe, expect, it } from 'vitest';
import { beadStand, between, dayLook, standAt, type Stand } from './day-look';

/* The sun switch's drawing, worked out from where its knob stands (day-look.ts). */

const shown = (stand: Stand, part: string) => Number(dayLook(stand)[part]?.opacity ?? 1);

describe('the sun switch', () => {
  it('shows one sign at each stop: the sun over its line, the sun, half light and half dark, the moon', () => {
    const [sunrise, day, dusk, night] = [0, 1, 2, 3].map(standAt) as [Stand, Stand, Stand, Stand];
    expect([sunrise, day, dusk, night].map((at) => shown(at, 'line'))).toEqual([1, 0, 0, 0]);
    expect([sunrise, day, dusk, night].map((at) => shown(at, 'rays'))).toEqual([1, 1, 0, 0]);
    expect([sunrise, day, dusk, night].map((at) => shown(at, 'disc'))).toEqual([1, 1, 1, 0]);
    expect([sunrise, day, dusk, night].map((at) => shown(at, 'moon'))).toEqual([0, 0, 1, 1]);
    // The eclipse is on the way only: no bead of light at any stop.
    expect([sunrise, day, dusk, night].map((at) => shown(at, 'spark'))).toEqual([0, 0, 0, 0]);
    expect(shown(standAt(1.65), 'spark')).toBe(1);
    // Half light, half dark: the dark's edge runs through the middle.
    const bite = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/u.exec(
      dayLook(dusk)['bite']?.transform ?? '',
    );
    const [x = 0, y = 0, r = 0] = (bite ?? []).slice(1).map(Number);
    expect(Math.hypot(x, y)).toBeCloseTo(r, 0);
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
          if (look.opacity === undefined || part === 'moon') continue;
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
