import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { groupPlaces31, keptInRow31 } from './group-lift31';

const row = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ left: i * 40, top: 0, width: 32, height: 32 }));

it('lifts the one pointed at 9 px; its neighbours step aside, less the further off, the rest not at all', () => {
  expect(groupPlaces31(row(6), 1)).toEqual([
    { x: -12, y: 0 },
    { x: 0, y: -9 },
    { x: 12, y: 0 },
    { x: 6, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 0 },
  ]);
});
it('steps up and down in a list that stands one under another', () => {
  const list = Array.from({ length: 3 }, (_, i) => ({ left: 0, top: i * 50, width: 200, height: 44 }));
  expect(groupPlaces31(list, 1)).toEqual([
    { x: 0, y: -12 },
    { x: 0, y: -9 },
    { x: 0, y: 12 },
  ]);
});
it('moves them alone: no other sheet draws what it marks them with, as a row in the hand is drawn', () => {
  const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');
  const marks = (sheet: string) => new Set(sheet.replace(/\/\*[^]*?\*\//gu, '').match(/data-[a-z-]+31/gu));
  const [mark] = read('group-lift31.ts').match(/(?<=setAttribute\(')data-[a-z0-9-]+/u) ?? [];
  expect(marks(read('group-lift31.css'))).toEqual(new Set([mark]));
  expect(marks(read('drag-lift31.css'))).not.toContain(mark);
});
it('leaves all in their places with none pointed at', () => {
  expect(groupPlaces31(row(2), -1)).toEqual([
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ]);
});
it('keeps words that move in a row inside its edge, however little room it has', () => {
  // The chat's rows: 4 px of room over and under two lines, in a 1 px edge.
  const row = { left: 0, top: 100, width: 200, height: 46 };
  const words = { left: 9, top: 105, width: 120, height: 36 };
  expect(keptInRow31({ x: 0, y: -6 }, words, row)).toEqual({ x: 0, y: -4 });
  expect(keptInRow31({ x: 0, y: 7 }, words, row)).toEqual({ x: 0, y: 4 });
  expect(keptInRow31({ x: -20, y: 3 }, words, row)).toEqual({ x: -8, y: 3 });
  // Words as tall as their row have nowhere to go.
  expect(keptInRow31({ x: 0, y: -6 }, { ...words, top: 100, height: 46 }, row)).toEqual({ x: 0, y: 0 });
});
