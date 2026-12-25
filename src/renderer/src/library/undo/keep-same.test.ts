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

/*
 * N29 (alpha.27): keepSame builds its copy only from the first part that differs, so a read that changed nothing (each
 * library change, every 2 s of an import) walks the two and builds nothing. What it keeps is as before, wherever the
 * first difference is: these pin that.
 */
describe('what a read keeps, wherever the first difference is', () => {
  const item = (id: string, v: number) => ({ id, v, at: { x: 0, y: 0 } });

  it('gives back prev itself, and each part of it, when nothing changed', () => {
    const before = { a: { x: 1, y: [1, 2, 3] }, b: [item('p', 1), item('q', 2)], c: 'words' };
    const again = { a: { x: 1, y: [1, 2, 3] }, b: [item('p', 1), item('q', 2)], c: 'words' };
    expect(keepSame(before, again)).toBe(before);
    expect(keepSame(before.b, again.b)).toBe(before.b);
    expect(keepSame(before.a.y, again.a.y)).toBe(before.a.y);
  });

  it('keeps every part after a change at the first place', () => {
    const before = [item('p', 1), item('q', 2), item('r', 3)];
    const after = keepSame(before, [item('p', 9), item('q', 2), item('r', 3)]);
    expect(after).not.toBe(before);
    expect(after).toEqual([item('p', 9), item('q', 2), item('r', 3)]);
    expect(after[0]).not.toBe(before[0]);
    expect(after[0]?.at).toBe(before[0]?.at);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).toBe(before[2]);
    const was = { a: { x: 1 }, b: { y: 2 }, c: { z: 3 } };
    const now = keepSame(was, { a: { x: 9 }, b: { y: 2 }, c: { z: 3 } });
    expect(now).toEqual({ a: { x: 9 }, b: { y: 2 }, c: { z: 3 } });
    expect(Object.keys(now)).toEqual(['a', 'b', 'c']);
    expect(now.b).toBe(was.b);
    expect(now.c).toBe(was.c);
  });

  it('keeps every part before a change at the last place', () => {
    const before = [item('p', 1), item('q', 2), item('r', 3)];
    const after = keepSame(before, [item('p', 1), item('q', 2), item('r', 9)]);
    expect(after).toEqual([item('p', 1), item('q', 2), item('r', 9)]);
    expect(after).toHaveLength(3);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).not.toBe(before[2]);
    const was = { a: { x: 1 }, b: { y: 2 }, c: { z: 3 } };
    const now = keepSame(was, { a: { x: 1 }, b: { y: 2 }, c: { z: 9 } });
    expect(now).toEqual({ a: { x: 1 }, b: { y: 2 }, c: { z: 9 } });
    expect(Object.keys(now)).toEqual(['a', 'b', 'c']);
    expect(now.a).toBe(was.a);
    expect(now.b).toBe(was.b);
  });

  it('makes a longer or a shorter list new, keeping the places both have', () => {
    const before = [item('p', 1), item('q', 2)];
    const longer = keepSame(before, [item('p', 1), item('q', 2), item('r', 3)]);
    expect(longer).not.toBe(before);
    expect(longer).toEqual([item('p', 1), item('q', 2), item('r', 3)]);
    expect(longer[0]).toBe(before[0]);
    expect(longer[1]).toBe(before[1]);
    const shorter = keepSame(before, [item('p', 1)]);
    expect(shorter).not.toBe(before);
    expect(shorter).toEqual([item('p', 1)]);
    expect(shorter[0]).toBe(before[0]);
  });

  it('makes an object with fewer keys than prev new, with prev’s values where they are the same', () => {
    const before: Record<string, unknown> = { a: { x: 1 }, b: { y: 2 }, c: { z: 3 } };
    const after = keepSame(before, { a: { x: 1 }, b: { y: 2 } });
    expect(after).not.toBe(before);
    expect(after).toEqual({ a: { x: 1 }, b: { y: 2 } });
    expect(Object.keys(after)).toEqual(['a', 'b']);
    expect(after['a']).toBe(before['a']);
    expect(after['b']).toBe(before['b']);
  });

  it('keeps next’s order of keys, with prev’s values where they are the same', () => {
    const before = { a: { x: 1 }, b: { y: 2 }, c: 1 };
    const after = keepSame(before, { c: 2, b: { y: 2 }, a: { x: 1 } });
    expect(Object.keys(after)).toEqual(['c', 'b', 'a']);
    expect(after.b).toBe(before.b);
    expect(after.a).toBe(before.a);
    const later = keepSame(before, { b: { y: 2 }, a: { x: 1 }, c: 2 });
    expect(Object.keys(later)).toEqual(['b', 'a', 'c']);
    expect(later.b).toBe(before.b);
  });

  it('gives back prev itself when only the order of its keys differs', () => {
    const before = { a: { x: 1 }, b: { y: 2 }, c: 1 };
    expect(keepSame(before, { c: 1, b: { y: 2 }, a: { x: 1 } })).toBe(before);
  });

  it('keeps the slides before one inserted near the top, and the equal parts of those after', () => {
    const before = doc(['one', 'two', 'three']);
    const after = keepSame(before, doc(['one', 'new', 'two', 'three']));
    expect(after).toEqual(doc(['one', 'new', 'two', 'three']));
    const [was] = before.groups;
    const [now] = after.groups;
    expect(now?.slides).toHaveLength(4);
    expect(now?.slides[0]).toBe(was?.slides[0]);
    expect(now?.slides[1]).not.toBe(was?.slides[1]);
    expect(now?.slides[1]?.elements[0]?.box).toBe(was?.slides[1]?.elements[0]?.box);
    expect(after.arrangements).toBe(before.arrangements);
  });
});

/*
 * U25: a read's own key "__proto__" (JSON.parse makes it a key like any other, as IPC's copy does) stays a key of its
 * own in what is kept. Set by plain assignment, that key sets the kept object's prototype instead: the key is lost,
 * and the object's other keys may be read from it.
 */
describe('a key named __proto__ (U25)', () => {
  const read = (json: string): Record<string, unknown> => JSON.parse(json) as Record<string, unknown>;
  /** Its own __proto__ key's value, and its prototype as any plain object's. */
  function ownKey(kept: Record<string, unknown>, value: unknown) {
    expect(Object.getOwnPropertyDescriptor(kept, '__proto__')?.value, 'its own __proto__ key').toEqual(value);
    expect(Object.getPrototypeOf(kept), 'its prototype').toBe(Object.prototype);
  }

  it('stays its own key when it changed, first or after another key that changed', () => {
    ownKey(keepSame(read('{"__proto__":{"a":1},"b":2}'), read('{"__proto__":{"a":2},"b":2}')), { a: 2 });
    ownKey(keepSame(read('{"b":1,"__proto__":{"a":1}}'), read('{"b":2,"__proto__":{"a":1}}')), { a: 1 });
  });

  it('stays its own key when it is the same, before a key that changed', () => {
    ownKey(keepSame(read('{"__proto__":{"a":1},"b":1}'), read('{"__proto__":{"a":1},"b":2}')), { a: 1 });
  });

  it('stays its own key when the read has fewer keys than before', () => {
    ownKey(keepSame(read('{"__proto__":{"a":1},"b":2,"c":3}'), read('{"__proto__":{"a":1},"b":2}')), {
      a: 1,
    });
  });
});
