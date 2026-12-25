import { afterEach, describe, expect, it, vi } from 'vitest';
import { cutLetters, outline, solidLetters } from './letters';

const cut = (text: string) => cutLetters(text, '700 40px sans-serif').map((letter) => letter.text);

describe('the letters a name is cut into', () => {
  it('takes one at a time, and a space is none', () => {
    expect(cut('Om Rao')).toEqual(['O', 'm', 'R', 'a', 'o']);
  });

  it('never cuts a joined Gujarati or Hindi letter, nor takes its vowel sign off', () => {
    expect(cut('પરીક્ષા')).toEqual(['પ', 'રી', 'ક્ષા']);
    expect(cut('વક્તા')).toEqual(['વ', 'ક્તા']);
    expect(cut('क्षेत्र')).toEqual(['क्षे', 'त्र']);
  });

  it('leaves a row whose letters all join as one', () => {
    expect(cut('مرحبا بكم')).toEqual(['مرحبا بكم']);
  });
});

/** A square ring, 4 pixels thick, as the picture of a letter with a hole: how much of it is there, and softened. */
function ring(): { seen: number[]; size: number } {
  const size = 24;
  const seen = new Array<number>(size * size * 4).fill(0);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const far = Math.max(Math.abs(x - 11.5), Math.abs(y - 11.5));
      seen[(y * size + x) * 4] = far < 8 && far > 4 ? 255 : 0;
      seen[(y * size + x) * 4 + 1] = Math.max(0, 255 - Math.abs(far - 6) * 60);
    }
  return { seen, size };
}

describe('the outline its sides stand on', () => {
  const { seen, size } = ring();
  const out: number[] = [];
  outline(seen, size, { x: 0, y: 0, wide: size, high: size }, (x, y) => [x, y], [3, 0.5], out);
  const pieces = Array.from({ length: out.length / 10 }, (_, i) => out.slice(i * 10, i * 10 + 10));

  it('closes round the letter and round the hole in it', () => {
    const ends = new Map<string, number>();
    for (const [x = 0, y = 0, , , u = 0, v = 0] of pieces)
      for (const key of [`${x.toFixed(2)} ${y.toFixed(2)}`, `${u.toFixed(2)} ${v.toFixed(2)}`])
        ends.set(key, (ends.get(key) ?? 0) + 1);
    expect(pieces.length).toBeGreaterThan(80);
    expect([...ends.values()].filter((times) => times !== 2)).toEqual([]);
  });

  it('says which way is out: away from the middle outside, towards it in the hole', () => {
    for (const [x = 0, y = 0, nx = 0, ny = 0] of pieces) {
      const outside = Math.max(Math.abs(x - 12), Math.abs(y - 12)) > 6;
      expect(Math.sign(nx * (x - 12) + ny * (y - 12)), `${String(x)} ${String(y)}`).toBe(outside ? 1 : -1);
    }
  });

  it('keeps each letter’s own turn with every piece', () => {
    expect(new Set(pieces.map((piece) => piece.slice(8).join(' ')))).toEqual(new Set(['3 0.5']));
  });
});

describe('a long name, cut while its letters come', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('cuts each letter once, the first at once and the others by their turn', () => {
    const ways = new Set<unknown>();
    const pen = new Proxy(
      {
        canvas: {},
        measureText: (text: string) => ({ width: text.length * 20 }),
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4).fill(255),
        }),
      },
      {
        get: (to, key): unknown => Reflect.get(to, key) ?? (() => undefined),
        set: (_, key, value) => {
          if (key === 'direction' || key === 'textAlign') ways.add(value);
          return true;
        },
      },
    );
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
    const cut: string[] = [];
    const gl = new Proxy({} as WebGL2RenderingContext, {
      get: (_, key) =>
        key === 'texSubImage2D'
          ? (...[, , x, y]: number[]) => cut.push(`${String(x)} ${String(y)}`)
          : () => ({}),
    });
    const row = { text: 'abcdefghij', line: 0, x: 0, width: 200, baseline: 60, size: 40, weight: 700 };
    const rest = { family: 'sans-serif', spacing: 0 };
    const letters = solidLetters(gl, [{ ...row, ...rest, direction: 'ltr' }], 1);
    expect(cut).toHaveLength(0);
    const after = [0, 0.3, 0.3, 0.6, 1, 1].map((turn) => {
      letters.until(turn);
      return cut.length;
    });
    expect(after).toEqual([1, 3, 3, 6, 10, 10]);
    expect(new Set(cut).size).toBe(10);
    // A row from the right is written so, and still from its left end.
    solidLetters(gl, [{ ...row, ...rest, text: 'مرحبا!', direction: 'rtl' }], 1).until(1);
    expect([...ways]).toEqual(['ltr', 'left', 'rtl']);
  });
});
