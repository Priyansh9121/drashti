import { rubberBand30 } from './console-pointer-drag30';
import { expect, it } from 'vitest';
import {
  dragLean31,
  magneticOffset30,
  magneticReach31,
  pointerCardAllowed30,
  pointerLight30,
  dragTilt30,
  flipOffset30,
} from './console-pointer-drag30';

it('magnetic paint stays within four pixels while its click target stays unchanged', () => {
  expect(magneticOffset30(100, -100, 20, 10)).toEqual({ x: 4, y: -4 });
  expect(magneticOffset30(0, 0, 20, 10)).toEqual({ x: 0, y: 0 });
  expect(magneticOffset30(10, 5, 20, 10)).toEqual({ x: 2, y: 2 });
  expect(magneticOffset30(10, 5, 0, 0)).toEqual({ x: 0, y: 0 });
});
it('pointer-only effects refuse keyboard, touch, reduced/Off and show-changing controls', () => {
  expect(pointerCardAllowed30(true, 'mouse', false)).toBe(true);
  for (const [enabled, pointer, show] of [
    [false, 'mouse', false],
    [true, 'touch', false],
    [true, '', false],
    [true, 'mouse', true],
  ] as const)
    expect(pointerCardAllowed30(enabled, pointer, show)).toBe(false);
});
it('light uses the exact 180px sample footprint and .34 peak, without moving content', () => {
  expect(pointerLight30(15, 26)).toEqual({ x: -75, y: -64, size: 180, opacity: 0.34 });
});
it('native row tilt follows speed, remains bounded, and refuses invalid coordinates', () => {
  expect(dragTilt30({ x: 0, y: 0, at: 10 }, { x: 8, y: 0, at: 18 })).toBe(4);
  expect(dragTilt30({ x: 8, y: 0, at: 10 }, { x: 0, y: 0, at: 18 })).toBe(-4);
  expect(dragTilt30({ x: 0, y: 0, at: 10 }, { x: 0, y: 0, at: 18 })).toBe(0);
  expect(dragTilt30({ x: 0, y: 0, at: 10 }, { x: NaN, y: 0, at: 18 })).toBe(0);
});
it('row FLIP starts at the currently displayed place, including an interrupted move', () => {
  expect(flipOffset30(120, 200, 15)).toBe(-65);
  expect(flipOffset30(200, 120, -10)).toBe(70);
});

it('gives one third beyond a list edge, at most24px, without creating a drop position', () => {
  expect(rubberBand30(30)).toBe(10);
  expect(rubberBand30(-90)).toBe(-24);
  expect(rubberBand30(1000)).toBe(24);
  expect(rubberBand30(0)).toBe(0);
});

const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});
it('a button alone is drawn ten pixels, and never so far that it meets the next one or the edge of its place', () => {
  const button = box(100, 100, 120, 32);
  const window = box(0, 0, 1440, 860);
  expect(magneticReach31(button, [], window)).toEqual({ x: 10, y: 10 });
  expect(magneticOffset30(60, -16, 60, 16, { x: 10, y: 10 })).toEqual({ x: 10, y: -10 });
  // Beside it, 8 px off: two pixels are always left between. Over and under it there is room.
  expect(magneticReach31(button, [box(228, 100, 80, 32)], window)).toEqual({ x: 6, y: 10 });
  // A row of keys keeps what it always had.
  expect(magneticReach31(button, [box(222, 100, 80, 32), box(20, 100, 76, 32)], window)).toEqual({
    x: 4,
    y: 10,
  });
  expect(magneticReach31(button, [box(100, 140, 120, 32)], window)).toEqual({ x: 10, y: 6 });
  expect(magneticReach31(button, [], box(93, 0, 1000, 860))).toEqual({ x: 7, y: 10 });
});
it('a lifted row leans up to eight degrees, a wide one less, so that its words can be read', () => {
  expect(dragLean31(160)).toBe(8);
  expect(dragLean31(600)).toBeCloseTo(5.74, 2);
  expect(dragTilt30({ x: 0, y: 0, at: 10 }, { x: 90, y: 0, at: 18 }, 8)).toBe(8);
  expect(dragTilt30({ x: 0, y: 0, at: 10 }, { x: 0, y: -90, at: 18 }, 8)).toBe(-8);
});
