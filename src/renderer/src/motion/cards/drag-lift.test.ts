import { expect, it } from 'vitest';
import drag from '../console/console-native-drag.ts?raw';
import { POINTER_CARD31 } from '../console/console-pointer-drag';
import { landingTop31, placesInSight31, roomFor31, solid31 } from './drag-lift';

const room = (...of: Parameters<typeof roomFor31>) => [...roomFor31(...of)].sort(([a], [b]) => a - b);

it('a row in the hand is a twentieth larger', () => {
  expect(POINTER_CARD31.heldScale).toBe(1.05);
});
it('three rows on each side of the line make way, the nearest most', () => {
  expect(room(4, null, 20)).toEqual([
    [1, -2],
    [2, -5],
    [3, -10],
    [4, 10],
    [5, 5],
    [6, 2],
  ]);
  // At the ends there are fewer, and the row that is in the hand is not among them.
  expect(room(0, null, 2)).toEqual([
    [0, 10],
    [1, 5],
  ]);
  expect(room(4, { first: 2, last: 2 }, 20).map(([row]) => row)).toEqual([1, 3, 4, 5, 6]);
});
it('none makes way for a drop that changes nothing: before the row itself, after it, or among its own slides', () => {
  for (const line of [3, 4, 5, 6]) expect(room(line, { first: 3, last: 5 }, 20)).toEqual([]);
  expect(room(7, { first: 3, last: 5 }, 20)).not.toEqual([]);
});
it('it lands where the list will have it, whichever side it came from', () => {
  const row = { top: 200, bottom: 244 };
  expect(landingTop31(row, 'before', 4, 44, false)).toBe(200);
  // From above, the row it is dropped before stays where it is, and it lies over that one.
  expect(landingTop31(row, 'before', 4, 44, true)).toBe(152);
  expect(landingTop31(row, 'after', 4, 44, false)).toBe(248);
  expect(landingTop31(row, 'after', 4, 44, true)).toBe(200);
});
it('measures the rows in sight, the one in the hand, and a deck out of sight once', () => {
  let measured = 0;
  const box = (name: string, top: number, height: number, deck: object | null = null) => ({
    name,
    closest: () => deck as Element | null,
    getBoundingClientRect: () => {
      measured += 1;
      return { top, bottom: top + height } as DOMRect;
    },
  });
  const rows = Array.from({ length: 300 }, (_, i) => {
    const deck = box('deck', i * 1000 - 10_000, 1000);
    return Array.from({ length: 21 }, (_, j) =>
      box(`${String(i)}.${String(j)}`, i * 1000 - 10_000 + j * 45, 44, deck),
    );
  }).flat();
  const [inHand] = rows;
  if (!inHand) throw new Error('no rows');
  const places = placesInSight31(rows, inHand, 800);
  expect(rows.filter((row) => places.has(row))).toEqual(
    rows.filter((row, i) => {
      const { top, bottom } = row.getBoundingClientRect();
      return i === 0 || (bottom > -200 && top < 1000);
    }),
  );
  measured = 0;
  placesInSight31(rows, inHand, 800);
  // 300 decks, the one in the hand and the 42 rows of the two decks near the window, never all 6,300.
  expect(measured).toBe(343);
});
it('reads how solid a ground is, however the browser writes its colour', () => {
  expect(solid31('rgb(12, 14, 20)')).toBe(1);
  expect(solid31('rgba(0, 0, 0, 0)')).toBe(0);
  expect(solid31('rgba(255, 255, 255, 0.5)')).toBe(0.5);
  expect(solid31('oklab(0.2 0.01 0.02 / 0.4)')).toBe(0.4);
  expect(solid31('color(srgb 0.1 0.2 0.3 / 60%)')).toBe(0.6);
  expect(solid31('oklch(0.6 0.1 80)')).toBe(1);
});
it('while the show is on the copy is the quiet one of before', () => {
  expect(drag).toMatch(/if \(flourish31\(\)\) \{\s*lift = liftDrag31/u);
  expect(drag).toContain("} else source.style.opacity = '.45';");
});
