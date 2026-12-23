import { expect, it } from 'vitest';
import { groupPlaces31 } from './group-lift31';

const row = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ left: i * 40, top: 0, width: 32, height: 32 }));

it('lifts the one pointed at 6 px; its neighbours step aside, less the further off, the rest not at all', () => {
  expect(groupPlaces31(row(6), 1)).toEqual([
    { x: -7, y: 0 },
    { x: 0, y: -6 },
    { x: 7, y: 0 },
    { x: 3, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 0 },
  ]);
});
it('steps up and down in a list that stands one under another', () => {
  const list = Array.from({ length: 3 }, (_, i) => ({ left: 0, top: i * 50, width: 200, height: 44 }));
  expect(groupPlaces31(list, 1)).toEqual([
    { x: 0, y: -7 },
    { x: 0, y: -6 },
    { x: 0, y: 7 },
  ]);
});
it('leaves all in their places with none pointed at', () => {
  expect(groupPlaces31(row(2), -1)).toEqual([
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ]);
});
