import { afterEach, describe, expect, it, vi } from 'vitest';
import { BEADS, FINE, FORM_H, type Form, formOf, ROOM_AT, runsTo } from './forms';
import type { ShowFrame } from '../frame';

/** Half the bar's width that stands for every character here, in points: a stroke as wide as a digit's. */
const HALF = 12;
/** A page whose every character is one upright bar in the middle of its place, but for “0”, which has two. */
function barsForLetters(): void {
  const context = (canvas: { width: number }) => {
    let said = '';
    return {
      fillText: (ch: string) => {
        said = ch;
      },
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(4 * w * h);
        const bars = said === '0' ? [0.3, 0.7] : [0.5];
        for (let y = ROOM_AT + 12; y < h - ROOM_AT - 12; y++)
          for (const bar of bars) {
            const middle = Math.round(bar * canvas.width);
            for (let x = middle - HALF; x < middle + HALF; x++) data[4 * (y * w + x) + 3] = 255;
          }
        return { data };
      },
    };
  };
  vi.stubGlobal('document', {
    createElement: () => {
      const canvas = { width: 300, height: 150, getContext: () => context(canvas) };
      return canvas;
    },
  });
}
const frame = (font: string): ShowFrame => ({ font }) as ShowFrame;
/** The four numbers of a form at a point. */
const numbers = ({ w, at }: Form, x: number, y: number): number[] => [
  ...at.subarray(4 * (y * w + x), 4 * (y * w + x) + 4),
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a character as numbers', () => {
  it('a liquid stands on a stroke as half a round rod does, and is told how far in it lies', () => {
    barsForLetters();
    const form = formOf(frame('A'), '1');
    expect(form.at).toHaveLength(4 * form.w * FORM_H);
    const middle = Math.round(0.5 * form.w);
    const y = FORM_H / 2;
    const r = HALF / FINE;
    for (const from of [0, 4, 8]) {
      const [right = 0, down = 0, square = 0, deep = 0] = numbers(form, middle + from, y);
      const x = (from + 0.5) / FINE;
      // Half a point leaks out through the edge at either side (forms.ts, pool): as a rod so much wider, no more.
      expect(square, `${String(from)} points out`).toBeGreaterThan(r * r - x * x);
      expect(square, `${String(from)} points out`).toBeLessThan((r + 1 / FINE) ** 2 - x * x);
      expect(right).toBeCloseTo(-2 * x, 1);
      expect(down).toBeCloseTo(0, 2);
      expect(deep).toBeCloseTo(r - x, 1);
    }
    // It falls through nothing at its edge and on below it, so that it can be joined with what is beside it.
    const out = numbers(form, middle + HALF + 6, y);
    expect(out[2]).toBeLessThan(0);
    expect(out[3]).toBeLessThan(0);
    for (const v of form.at) if (!Number.isFinite(v)) throw new Error('no number');
  });

  it('its drops lie in its strokes, spread over all of them, and each runs to one of the next character', () => {
    barsForLetters();
    const [one, two] = ['1', '0'].map((ch) => formOf(frame('B'), ch)) as [Form, Form];
    for (const form of [one, two])
      for (let i = 0; i < BEADS; i++) {
        const [x = 0, y = 0, r = 0] = form.beads.subarray(3 * i, 3 * i + 3);
        const at = numbers(form, Math.round(x * FINE + ROOM_AT - 0.5), Math.round(y * FINE + ROOM_AT - 0.5));
        expect(at[3]).toBeGreaterThan(0);
        expect(r).toBeGreaterThan(0.02);
      }
    const across = (two.w - 2 * ROOM_AT) / FINE / 2;
    const left = [...Array(BEADS).keys()].filter((i) => (two.beads[3 * i] ?? 0) < across).length;
    expect(left).toBeGreaterThan(5);
    expect(left).toBeLessThan(13);
    const goes = runsTo(frame('B'), '1', '0');
    const all = (of: Float32Array) =>
      [...Array(BEADS).keys()].map((i) => of.subarray(3 * i, 3 * i + 3).join()).sort();
    expect(all(goes)).toEqual(all(two.beads));
  });
});
