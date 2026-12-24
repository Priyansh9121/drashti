import { describe, expect, it } from 'vitest';
import { ALIGHT, FREE, type Ink, INKS, type Polar, RINGS, type Shape, SHAPES } from './rangoli-design';

/** Every point a part reaches, with the half of a line's or a dot's own width. */
function reach(shape: Shape): { points: readonly Polar[]; more: number } {
  switch (shape.kind) {
    case 'line':
      return { points: shape.path, more: shape.wide / 2 };
    case 'field':
      return { points: shape.paths.flat(), more: 0 };
    case 'band':
      return { points: [shape.from, shape.to].map((r): Polar => [r, 0]), more: 0 };
    case 'dots':
      return { points: shape.at, more: shape.size };
  }
}

describe('the rangoli', () => {
  it('grows ring by ring: none is begun before the one within it is whole', () => {
    const order = SHAPES.map(({ ring }) => ring);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(RINGS.length);
    expect([...RINGS]).toEqual([...RINGS].sort((a, b) => a - b));
  });

  it('is folded eight times, or a multiple of that, in every ring', () => {
    for (const { folds, ring } of SHAPES) expect(folds % 8, `ring ${String(ring)}`).toBe(0);
  });

  it('leaves its middle free for the time, and each part stays within its own ring', () => {
    for (const shape of SHAPES) {
      const { points, more } = reach(shape);
      const far = points.map(([r]) => r);
      const where = `${shape.kind} of ${shape.ink} in ring ${String(shape.ring)}`;
      expect(Math.min(...far) - more, where).toBeGreaterThanOrEqual(FREE);
      expect(Math.max(...far) + more, where).toBeLessThanOrEqual((RINGS[shape.ring] ?? 0) + 0.005);
    }
  });

  it('is the same on both sides of each fold: whatever leans one way has its like leaning the other', () => {
    for (const ring of RINGS.keys()) {
      const own = SHAPES.filter((s) => s.ring === ring && s.kind !== 'band');
      for (const shape of own) {
        const fold = (2 * Math.PI) / shape.folds;
        const like = own
          .filter((s) => s.kind === shape.kind && s.ink === shape.ink && s.folds === shape.folds)
          .flatMap((s) => reach(s).points);
        for (const [r, a] of reach(shape).points) {
          const near = like.some(([r1, a1]) => {
            const apart = (((a + a1) % fold) + fold) % fold;
            return Math.hypot(r - r1, r * Math.min(apart, fold - apart)) < 0.001;
          });
          expect(near, `${shape.kind} of ${shape.ink} in ring ${String(ring)} at ${r.toFixed(3)}`).toBe(true);
        }
      }
    }
  });

  it('keeps each powder its own colour as it glows: no blue goes over to violet, no yellow to lemon', () => {
    const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (const ink of Object.keys(INKS) as Ink[]) {
      const [[r0 = 0, g0 = 0, b0 = 0], [r = 0, g = 0, b = 0]] = [parts(INKS[ink]), parts(ALIGHT[ink])];
      expect(r + g + b, `${ink} is lighter`).toBeGreaterThan(r0 + g0 + b0);
      if (ink === 'indigo') expect(r, 'less red than green in the blue').toBeLessThan(g * 0.7);
      if (ink === 'yellow') expect(g, 'a warm yellow').toBeLessThan(r * 0.85);
    }
  });
});
