import { describe, expect, it } from 'vitest';
import { keepRows, keepSame } from './keep-same';

const slide = (id: string, words: string) => ({
  id,
  elements: [{ kind: 'text', words, box: { x: 0, y: 0 } }],
});
const doc = (words: string[]) => ({
  id: 'p1',
  name: 'Placeholder kirtan',
  groups: [{ id: 'g1', name: 'Verse', slides: words.map((w, i) => slide(`s${String(i)}`, w)) }],
  arrangements: [],
  passage: null,
});

describe('a library read keeps what the window already has', () => {
  it('keeps the whole when nothing changed', () => {
    const before = doc(['one', 'two', 'three']);
    const again = doc(['one', 'two', 'three']);
    expect(again).not.toBe(before);
    expect(keepSame(before, again)).toBe(before);
  });

  it('keeps each unchanged slide as it was, and takes the changed one', () => {
    const before = doc(['one', 'two', 'three']);
    const after = keepSame(before, doc(['one', 'TWO', 'three']));
    expect(after).not.toBe(before);
    expect(after).toEqual(doc(['one', 'TWO', 'three']));
    const [was] = before.groups;
    const [now] = after.groups;
    expect(now?.slides[0]).toBe(was?.slides[0]);
    expect(now?.slides[1]).not.toBe(was?.slides[1]);
    expect(now?.slides[2]).toBe(was?.slides[2]);
    // The changed slide's own unchanged parts are kept too.
    expect(now?.slides[1]?.elements[0]?.box).toBe(was?.slides[1]?.elements[0]?.box);
  });

  it('takes a slide added, removed or moved as it comes', () => {
    const before = doc(['one', 'two']);
    const added = keepSame(before, doc(['one', 'two', 'three']));
    expect(added).toEqual(doc(['one', 'two', 'three']));
    expect(added.groups[0]?.slides[0]).toBe(before.groups[0]?.slides[0]);
    const removed = keepSame(before, doc(['one']));
    expect(removed).toEqual(doc(['one']));
    expect(removed.groups[0]?.slides).toHaveLength(1);
    const swapped = keepSame(before, doc(['two', 'one']));
    expect(swapped).toEqual(doc(['two', 'one']));
  });

  it('notices a field added, removed or set to null or undefined', () => {
    const before: Record<string, unknown> = { a: 1, b: { c: 2 } };
    expect(keepSame(before, { a: 1, b: { c: 2 }, d: undefined })).toEqual({
      a: 1,
      b: { c: 2 },
      d: undefined,
    });
    expect(keepSame(before, { a: 1, b: { c: 2 }, d: undefined })).not.toBe(before);
    expect(keepSame(before, { a: 1 })).toEqual({ a: 1 });
    expect(keepSame(before, { a: 1, b: null })).toEqual({ a: 1, b: null });
    expect(keepSame(before, { b: { c: 2 }, a: 1 })).toBe(before);
  });

  it('takes the new value where the kind differs, and anything not plain data as it comes', () => {
    expect(keepSame<unknown>([1, 2], { 0: 1, 1: 2 })).toEqual({ 0: 1, 1: 2 });
    expect(keepSame<unknown>({ a: 1 }, [1])).toEqual([1]);
    expect(keepSame<unknown>(1, '1')).toBe('1');
    expect(keepSame(Number.NaN, Number.NaN)).toBeNaN();
    const at = new Date(0);
    const again = new Date(0);
    expect(keepSame(at, again)).toBe(again);
  });

  it('keeps the library list as it was when a refresh brings the same rows, and each unchanged row when one changed', () => {
    const rows = (n: number, renamed?: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `p${String(i)}`,
        name: i === renamed ? 'Renamed' : `Placeholder ${String(i)}`,
        slideCount: 4,
        kirtan: { category: null, occasions: [] as string[] },
      }));
    const before = rows(500);
    expect(keepSame(before, rows(500))).toBe(before);
    const after = keepSame(before, rows(500, 7));
    expect(after).not.toBe(before);
    expect(after[6]).toBe(before[6]);
    expect(after[7]).not.toBe(before[7]);
    expect(after[7]?.kirtan).toBe(before[7]?.kirtan);
  });
});

describe('the library list read again', () => {
  const row = (id: string, name = `Placeholder ${id}`) => ({ id, name, slideCount: 4, kirtan: null });

  it('keeps each row that is the same, matched by id, in the new order, always as a new list', () => {
    const before = [row('a'), row('c'), row('d')];
    const after = keepRows(before, [row('a'), row('b'), row('c'), row('d', 'Renamed')]);
    expect(after).not.toBe(before);
    expect(after.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(after[0]).toBe(before[0]);
    expect(after[2]).toBe(before[1]);
    expect(after[3]).not.toBe(before[2]);
    expect(after[3]?.name).toBe('Renamed');
    const same = keepRows(before, [row('a'), row('c'), row('d')]);
    expect(same).not.toBe(before);
    expect(same).toEqual(before);
    same.forEach((r, i) => {
      expect(r).toBe(before[i]);
    });
  });
});
