import { expect, it } from 'vitest';
import { CARD_TILT31, cardTilt31, newPaint31, pressBegan31 } from './card-tilt';
import { MAGNETIC30 } from '../console/console-pointer-bindings';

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
  // Left out as soon as it can lean, not only while it does. Today's tiles carry both marks (operator/today/Today.tsx).
  expect(MAGNETIC30).toContain('[data-console-magnetic30]:not([data-tilt31])');
});
it('is painted again as it is chosen under the pointer, or the colour changes, and not as it merely moves', () => {
  for (const name of ['class', 'data-chosen', 'aria-pressed', 'aria-checked', 'data-appearance'])
    expect(newPaint31([null, name]), name).toBe(true);
  expect(newPaint31(['style', 'data-tilting31', 'data-console-pointer30', null])).toBe(false);
  expect(newPaint31([])).toBe(false);
});
it('hears a press on its drawn edge, a few pixels outside the flat card, and never one on a neighbour', () => {
  /** What holds what, as the page's own `contains`. */
  const node = (...held: unknown[]) => {
    const self = { contains: (other: unknown): boolean => other === self || held.includes(other) };
    return self as unknown as Element;
  };
  const inside = node();
  const host = node(inside);
  const neighbour = node();
  const list = node(host, inside, neighbour);
  const card = { host, box: { left: 100, top: 100, right: 300, bottom: 200 } };
  const at = (clientX: number, clientY: number) => ({ clientX, clientY });
  expect(pressBegan31(host, card, at(150, 150))).toBe(true);
  expect(pressBegan31(inside, card, at(150, 150))).toBe(true);
  // The list heard it, just off the card: on each side, and at a corner.
  for (const [x, y] of [
    [97, 150],
    [303, 150],
    [200, 97],
    [303, 203],
  ] as const)
    expect(pressBegan31(list, card, at(x, y)), `${String(x)}, ${String(y)}`).toBe(true);
  expect(pressBegan31(list, card, at(306, 150))).toBe(false);
  expect(pressBegan31(neighbour, card, at(302, 150))).toBe(false);
});

it('leans a card with a QR code on it by 4 degrees at the most, so that a phone still reads it', () => {
  expect(CARD_TILT31.code).toBe(4);
  for (const [width, height] of [
    [240, 216],
    [520, 220],
  ] as const) {
    const corner = cardTilt31(0, height, width, height, CARD_TILT31.code);
    expect(corner.x).toBe(4);
    expect(corner.y).toBe(4);
  }
});
