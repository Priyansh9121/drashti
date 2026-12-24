import { expect, it } from 'vitest';
import { petalsFor } from './petals';

const plate = { x: 40, y: 30, w: 600, h: 220 };
/** Every petal as its twelve numbers, those lying left of `before`. */
const petalsOf = (w: number, before = Infinity): string[] => {
  const all = petalsFor({ ...plate, w });
  const out: string[] = [];
  for (let i = 0; i < all.length; i += 12) if ((all[i] ?? 0) < before) out.push(all.slice(i, i + 12).join());
  return out;
};

it('lays the same petals every time', () => {
  expect(petalsOf(600)).toEqual(petalsOf(600));
});

it('keeps every petal where it lies while the plate grows to a longer name', () => {
  // The garland's last head before the corner grows into its room, so up to there.
  const lying = petalsOf(600, 560);
  expect(lying.length).toBeGreaterThan(800);
  for (const w of [601.5, 612, 640, 700]) {
    const wider = new Set(petalsOf(w));
    expect(
      lying.filter((petal) => !wider.has(petal)),
      `${String(w)} wide`,
    ).toEqual([]);
  }
});

it('covers the ground and all four sides of a plate of any size', () => {
  for (const [w, h] of [
    [320, 140],
    [1500, 300],
  ] as const) {
    const all = petalsFor({ x: 0, y: 0, w, h });
    const near = (x: number, y: number) => {
      for (let i = 0; i < all.length; i += 12)
        if (Math.hypot((all[i] ?? 0) - x, (all[i + 1] ?? 0) - y) < 42) return true;
      return false;
    };
    for (let k = 0; k <= 20; k++) {
      const t = k / 20;
      for (const [x, y] of [
        [t * w, 3],
        [t * w, h / 2],
        [t * w, h - 3],
        [3, t * h],
        [w - 3, t * h],
      ] as const)
        expect(near(x, y), `${String(x)}, ${String(y)} of ${String(w)} by ${String(h)}`).toBe(true);
    }
  }
});
