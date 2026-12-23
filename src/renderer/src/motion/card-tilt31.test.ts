import { expect, it } from 'vitest';
import { CARD_TILT31, cardTilt31, newPaint31 } from './card-tilt31';
import { MAGNETIC30 } from './console-pointer-bindings30';

it('leans the side pointed at nearer, flat in the middle, 7 degrees at most, and the light the other way', () => {
  const at = (x: number, y: number) => cardTilt31(x, y, 200, 120);
  expect(at(100, 60)).toEqual({ x: 0, y: 0, light: 0 });
  // Right edge: turned about the upright, light gone left. A turn's sign is CSS's own (rotateY < 0 brings the right near).
  expect(at(200, 60)).toEqual({ x: 0, y: -CARD_TILT31.degrees, light: -22 });
  expect(at(0, 60)).toEqual({ x: 0, y: CARD_TILT31.degrees, light: 22 });
  expect(at(100, 120).x).toBe(CARD_TILT31.degrees);
  expect(at(100, 0).x).toBe(-CARD_TILT31.degrees);
  // Off the card (its leaning edge reaches further): never more.
  expect(at(900, 900)).toEqual(at(200, 120));
});
it('leans a wide card less, so that no edge comes nearer than 26 px', () => {
  const { y } = cardTilt31(700, 0, 700, 120);
  expect(Math.abs(y)).toBeLessThan(CARD_TILT31.degrees);
  expect(350 * Math.sin((Math.abs(y) * Math.PI) / 180)).toBeCloseTo(CARD_TILT31.nearest, 0);
});
it('says nothing odd of a card with no size', () => {
  expect(cardTilt31(5, 5, 0, 0)).toEqual({ x: 0, y: 0, light: 0 });
});
it('is never on a card the magnet draws aside too: both put its paint aside, and it would stay without any', () => {
  // Left out as soon as it can lean, not only while it does. Today's tiles carry both marks (operator/Today.tsx).
  expect(MAGNETIC30).toContain('[data-console-magnetic30]:not([data-tilt31])');
});
it('is painted again as it is chosen under the pointer, or the colour changes, and not as it merely moves', () => {
  for (const name of ['class', 'data-chosen', 'aria-pressed', 'aria-checked', 'data-appearance'])
    expect(newPaint31([null, name]), name).toBe(true);
  expect(newPaint31(['style', 'data-tilting31', 'data-console-pointer30', null])).toBe(false);
  expect(newPaint31([])).toBe(false);
});
