import { describe, expect, it } from 'vitest';
import { keepSame } from './keep-same';

/*
 * N29 (alpha.27): a read builds only what it returns. keep-same.test.ts pins the values and objects a read gives,
 * which the old way gave too: it copied every level of a read, then dropped each copy that was the same as before
 * (reports/n-a27-keepsame.md). These rows count what a read builds, not how long it takes:
 *   - each array made from a read's arrays by map, filter, slice, splice, concat, flat or flatMap: these make it
 *     through the array's own constructor (its species), here Watched, which notes each one it makes;
 *   - each new object a read copies the field WATCHED into by assignment ([[Set]]: out[key] = …, as keep-same.ts
 *     copies a level key by key, or Object.assign): every object here has that field, and for the length of one
 *     read Object.prototype holds a setter for it, which the assignment reaches, as a new object has no such field.
 * An unchanged read must build nothing, and a changed one nothing that it then drops.
 *
 * Limits: only those two ways are seen. A copy made otherwise passes these rows unseen: an object from a literal,
 * a spread ({ ...x }), Object.fromEntries, structuredClone or JSON.parse (each defines its fields, never [[Set]]),
 * or one that leaves WATCHED out; an array from a literal, a spread ([...a]), Array.from, Array.of or new Array.
 * keep-same.ts builds by slice, by out[key] = … into a new {}, and, for another length, into a new [] (unseen: these
 * rows keep every length); keepRows by map. A change to another way must widen these rows.
 */

const WATCHED = 'placeholderWatched';
let built: object[] = [];

class Watched extends Array<unknown> {
  constructor(...items: unknown[]) {
    super(...items);
    built.push(this);
  }
}

/** `value` with its arrays made Watched and its plain objects given WATCHED. */
function watched(value: unknown): unknown {
  if (Array.isArray(value)) return Watched.from(value.map(watched));
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, part] of Object.entries(value)) out[key] = watched(part);
  out[WATCHED] = true;
  return out;
}

/** What `read` returns, and every array and plain object it built on the way. */
function watching<T>(read: () => T): { result: T; made: object[] } {
  built = [];
  Object.defineProperty(Object.prototype, WATCHED, {
    configurable: true,
    set(this: object, value: unknown) {
      built.push(this);
      Object.defineProperty(this, WATCHED, { value, writable: true, enumerable: true, configurable: true });
    },
  });
  try {
    const result = read();
    return { result, made: [...built] };
  } finally {
    Reflect.deleteProperty(Object.prototype, WATCHED);
    built = [];
  }
}

/** Every array and object in `value`. */
function parts(value: unknown, into = new Set<unknown>()): Set<unknown> {
  if (value === null || typeof value !== 'object' || into.has(value)) return into;
  into.add(value);
  for (const part of Object.values(value)) parts(part, into);
  return into;
}

const slide = (id: string, words: string) => ({
  id,
  elements: [{ kind: 'text', words, box: { x: 0, y: 0 } }],
});
const doc = (words: string[]) =>
  watched({
    id: 'p1',
    name: 'Placeholder kirtan',
    groups: [
      { id: 'g1', name: 'Verse', slides: words.map((w, i) => slide(`s${String(i)}`, w)) },
      { id: 'g2', name: 'Chorus', slides: [slide('c0', 'refrain')] },
    ],
    arrangements: [],
    passage: null,
  });
const WORDS = ['one', 'two', 'three', 'four', 'five', 'six'];

describe('a library read builds only what it returns (N29)', () => {
  it('builds nothing when nothing changed', () => {
    const before = doc(WORDS);
    const again = doc(WORDS);
    const { result, made } = watching(() => keepSame(before, again));
    expect(result).toBe(before);
    expect(made).toEqual([]);
  });

  it('builds only the way to what changed, and keeps all it builds', () => {
    const before = doc(WORDS);
    const after = doc(WORDS.map((w, i) => (i === 3 ? 'FOUR' : w)));
    const { result, made } = watching(() => keepSame(before, after));
    expect(result).toEqual(after);
    // The changed presentation is new, and seen built.
    expect(result).not.toBe(before);
    expect(made).toContain(result);
    const kept = parts(result);
    expect(made.filter((part) => !kept.has(part))).toEqual([]);
  });
});
