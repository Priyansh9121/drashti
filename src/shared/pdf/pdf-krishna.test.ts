import { describe, expect, it } from 'vitest';
import { krishnaReader } from './pdf-krishna';

type Shape = number[][];
/** A TrueType font of these letters, in their order, and a shape for each after the first: points, or others' numbers. */
function font(letters: string, shapes: (Shape | number[])[]): Uint8Array {
  const words = (...numbers: number[]) => numbers.flatMap((n) => [(n >> 8) & 255, n & 255]);
  const drawn = shapes.map((shape) => {
    if (typeof shape[0] === 'number')
      return [
        ...words(-1, 0, 0, 0, 0),
        ...(shape as number[]).flatMap((n, at) => [...words(at < shape.length - 1 ? 0x20 : 0, n), 5, 0]),
      ];
    const points = shape as Shape;
    if (!points.length) return [];
    return [
      ...words(1, 0, 0, 0, 0, points.length - 1, 0),
      ...points.map(() => 1),
      ...points.flatMap(([x = 0]) => words(x)),
      ...points.flatMap(([, y = 0]) => words(y)),
    ];
  });
  const glyf = drawn.flatMap((bytes) => [...bytes, ...(bytes.length % 2 ? [0] : [])]);
  let end = 0;
  const loca = words(0, ...drawn.map((bytes) => (end += Math.ceil(bytes.length / 2))));
  const codes = Array.from(letters, (letter) => letter.charCodeAt(0));
  const wide = codes.length * 2;
  const list = [
    ...words(4, 16 + wide * 4, 0, wide, 0, 0, 0, ...codes, 0, ...codes),
    ...words(...codes.map((code, at) => at + 1 - code), ...codes.map(() => 0)),
  ];
  const tables: Record<string, number[]> = {
    cmap: [...words(0, 1, 3, 1, 0, 12), ...list],
    glyf,
    head: Array.from({ length: 54 }, () => 0),
    loca,
  };
  const names = Object.keys(tables);
  let place = 12 + names.length * 16;
  const entries = names.flatMap((name) => {
    const from = place;
    place += tables[name]?.length ?? 0;
    return [...Array.from(name, (c) => c.charCodeAt(0)), 0, 0, 0, 0, ...words(0, from), 0, 0, 0, 0];
  });
  return new Uint8Array([
    ...words(1, 0, names.length, 0, 0, 0),
    ...entries,
    ...names.flatMap((name) => tables[name] ?? []),
  ]);
}
const TRIANGLE = [
  [0, 0],
  [300, 10],
  [-20, 400],
];
const OTHER = [
  [0, 0],
  [300, 10],
  [-20, 401],
];

describe('a shape of KrishnaUni', () => {
  const seen = (bytes: Uint8Array, letters: string) => {
    const names: string[] = [];
    const known = { get: (name: string) => void names.push(name) };
    const read = krishnaReader(bytes, known);
    for (const letter of letters) read(letter);
    return names;
  };

  it('is known by its outline, wherever it stands in the part of the font and whatever it is called there', () => {
    const [a, b, both] = seen(font('ABC', [[], TRIANGLE, OTHER, [1, 2]]), 'ABC');
    const [turned, first, again] = seen(font('!Zઘ', [[], [3, 2], TRIANGLE, OTHER]), '!Zઘ');
    expect(new Set([a, b, both, turned]).size).toBe(4);
    expect([again, first]).toEqual([b, a]);
  });

  it('is nothing where the font does not have it, or is broken, or is made to be read without an end', () => {
    const own = font('A', [[], [1, 1, 1]]);
    expect(seen(own, 'AB')).toEqual(['0', '0']);
    expect(seen(own.slice(0, 90), 'A')).toEqual(['0']);
    expect(krishnaReader(own)('A')).toBeUndefined();
  });
});
