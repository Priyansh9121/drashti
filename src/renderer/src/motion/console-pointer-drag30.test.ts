import { expect, it } from 'vitest';
import {
  magneticOffset30,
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
  for (const [enabled, pointer, show] of [[false, 'mouse', false], [true, 'touch', false], [true, '', false], [true, 'mouse', true]] as const)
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
