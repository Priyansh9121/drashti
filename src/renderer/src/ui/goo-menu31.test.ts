import { expect, it } from 'vitest';
import { dropsOf31, GOO31 } from './goo-menu31';

it('gives each choice a drop: together they are the whole menu, and each starts, small, at the button', () => {
  const choices = [
    { left: 6, top: 6, width: 288, height: 40 },
    { left: 6, top: 46, width: 288, height: 30 },
    { left: 6, top: 90, width: 288, height: 30 },
  ];
  const drops = dropsOf31({ width: 300, height: 126 }, choices, { x: 260, y: -8 });
  expect(drops.map((d) => [d.top, d.height])).toEqual([
    [0, 46],
    [46, 37],
    [83, 43],
  ]);
  for (const drop of drops) {
    expect(drop.left + drop.width / 2 + drop.dx).toBe(260);
    expect(drop.top + drop.height / 2 + drop.dy).toBe(-8);
    expect(drop.small.x * drop.width).toBeCloseTo(drop.small.y * drop.height);
  }
  expect(drops.map((d) => d.delay)).toEqual([0, GOO31.apart, 2 * GOO31.apart]);
});
