import { expect, it } from 'vitest';
import { textFootprint30, textFitScale30, requestedPlateWidth30 } from './lower-third-text-fit-30';
it('includes both centered ink bearings instead of only advance or scrollWidth', () => {
  expect(textFootprint30({ advance: 20, left: 4, right: 23, ascent: 15, descent: 5 }, 'centre')).toEqual({
    width: 28,
    height: 20,
  });
});
it('shrinks wide Gujarati or Latin clusters whole without enlarging an already fitting name', () => {
  expect(
    textFitScale30({ width: 40, height: 30 }, [
      { width: 50, height: 20 },
      { width: 60, height: 25 },
    ]),
  ).toBeCloseTo(2 / 3);
  expect(textFitScale30({ width: 40, height: 30 }, [{ width: 20, height: 20 }])).toBe(1);
});
it('uses the same minimum scale across current and next glyphs, including height', () => {
  expect(
    textFitScale30({ width: 30, height: 20 }, [
      { width: 20, height: 40 },
      { width: 40, height: 20 },
    ]),
  ).toBe(0.5);
});
it('rejects unavailable or nonfinite measurement without corrupting authored geometry', () => {
  expect(textFitScale30({ width: 0, height: 20 }, [{ width: 50, height: 20 }])).toBe(1);
  expect(textFitScale30({ width: 40, height: 20 }, [{ width: NaN, height: 20 }])).toBe(1);
});

it('grows the complete plate before shrinking, capped at its authored safe width', () => {
  expect(requestedPlateWidth30(37, 88, 800, 600, 20)).toBe(47);
  expect(requestedPlateWidth30(80, 88, 900, 600, 20)).toBe(88);
  expect(requestedPlateWidth30(37, 88, 500, 600, 20)).toBe(37);
});
