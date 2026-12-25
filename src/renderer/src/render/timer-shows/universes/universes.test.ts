import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { universes } from './universes';

/*
 * What stands still in the journey through universes (alpha.31): the glass and the time in it, read from what is drawn
 * where there is no chip to draw the worlds (the glass is the same with one).
 */

interface Digit {
  ch: string;
  size: number;
  x: number;
  y: number;
  a: number;
}
interface Seen {
  glass: { x: number; y: number; w: number; h: number; a: number } | null;
  digits: Digit[];
}

/** Draws a frame and reads its glass and its digits, each digit once (its shade is written first, under it). */
function seen(f: ShowFrame): Seen {
  const own: Seen = { glass: null, digits: [] };
  const state: Record<string, unknown> = { globalAlpha: 1, font: '' };
  const gradient = { addColorStop: () => undefined };
  const context = new Proxy(state, {
    get: (_, key) => {
      if (key === 'roundRect')
        return (x: number, y: number, w: number, h: number) => {
          own.glass = { x, y, w, h, a: Number(state['globalAlpha']) };
        };
      if (key === 'fillText')
        return (ch: string, x: number, y: number) => {
          if (typeof state['fillStyle'] === 'string') return;
          const size = Number(/(\d+)px/u.exec(String(state['font']))?.[1]);
          own.digits.push({ ch, size, x, y, a: Number(state['globalAlpha']) });
        };
      if (String(key).startsWith('create')) return () => gradient;
      return key in state ? state[String(key)] : () => undefined;
    },
    set: (_, key, value) => Reflect.set(state, key, value),
  });
  universes(context as unknown as CanvasRenderingContext2D, f);
  return own;
}

const T0 = new Date(2026, 11, 25, 18, 0).getTime();
const at = (
  left: number,
  look: Partial<typeof DEFAULT_TIMER_LOOK> = {},
  w = 1920,
  h = 1080,
  total = 300_000,
) =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, ...look },
      timer: {
        id: 't',
        name: 'Placeholder',
        kind: 'countdown',
        durationMs: total,
        targetTime: null,
        allowsOverrun: false,
        startedAt: T0,
        elapsedMs: 0,
      },
      shownAt: T0 - 700,
      style: null,
    },
    T0 + total - left,
    w,
    h,
  );
const SHAPES = [
  [1920, 1080],
  [1440, 1080],
  [1080, 1920],
  [499, 281],
  [1920, 480],
] as const;

describe('the time in its glass', () => {
  beforeEach(() => {
    const canvas = () => ({
      width: 1,
      height: 1,
      getContext: () =>
        new Proxy({}, { get: () => () => ({ addColorStop: () => undefined }), set: () => true }),
    });
    vi.stubGlobal('document', { createElement: canvas });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is whole and white in every frame: as a digit changes, as the glass draws together, in the last ten seconds', () => {
    for (const from of [242_300, 180_100, 11_100, 5_050, 1_085])
      for (let i = 0; i < 66; i++) {
        const f = at(from - (i * 1000) / 60);
        const { digits, glass } = seen(f);
        const seconds = Math.ceil((f.left ?? 0) / 1000);
        const said = digits.map(({ ch }) => ch).join('');
        expect(said).toBe(seconds <= 10 ? String(Math.max(1, seconds)) : f.text);
        for (const { a } of digits) expect(a, `${String(f.left)} ms left`).toBe(1);
        expect(glass?.a).toBe(1);
      }
  });

  it('lies within the glass, clear of its rim, on a wall of any shape and with every time', () => {
    for (const [w, h] of SHAPES)
      for (const label of ['', 'Placeholder ends in'])
        for (const size of [-3, 0, 4])
          for (const [left, total] of [
            [3_890_300, 3_900_000],
            [599_300, 600_000],
            [242_300, 300_000],
            [9_300, 300_000],
            [4_300, 300_000],
          ] as const) {
            const { digits, glass } = seen(at(left, { label, size }, w, h, total));
            const where = `${String(w)} x ${String(h)}, “${label}”, size ${String(size)}, ${String(left)} ms left`;
            if (!glass) throw new Error(`no glass: ${where}`);
            const round = glass.h / 2;
            const middle = glass.y + round;
            for (const digit of digits) {
              // Its farthest corner, from the middle line of the glass: the digits of the bundled fonts are 0.714 em tall.
              const wide = /\d/u.test(digit.ch) ? 0.29 : 0.13;
              const [left_, right] = [digit.x - wide * digit.size, digit.x + wide * digit.size];
              const past = Math.max(glass.x + round - left_, right - (glass.x + glass.w - round), 0);
              const up = Math.max(middle - (digit.y - 0.714 * digit.size), digit.y - middle);
              expect(Math.hypot(past, up), `${digit.ch}, ${where}`).toBeLessThan(0.97 * round);
            }
            expect(glass.x, where).toBeGreaterThanOrEqual(0);
            expect(glass.y + glass.h, where).toBeLessThanOrEqual(h);
            // Its label is above it, and its shade with it.
            if (label !== '') expect(glass.y, where).toBeGreaterThanOrEqual(h * LABEL_FOOT - 1);
          }
  });

  it('is a fifth smaller before the last ten seconds on a whole screen, so that much is seen of the worlds', () => {
    const [before, last] = [seen(at(242_300)), seen(at(4_300))].map(({ digits }) => digits[0]?.size ?? 0);
    expect((before ?? 0) / 1080).toBeCloseTo(0.62 * 0.46 * 1.12, 2);
    expect((last ?? 0) / 1080).toBeGreaterThan(0.45);
    // In a corner the panel is small itself.
    expect((seen(at(242_300, { place: 'top-right' }, 499, 281)).digits[0]?.size ?? 0) / 281).toBeGreaterThan(
      0.4,
    );
  });

  it('is gone from its glass at zero; one that stays comes back over the Earth once all is still', () => {
    expect(seen(at(-150)).digits.map(({ ch }) => ch)).toEqual(['1']);
    expect(seen(at(-600))).toEqual({ glass: null, digits: [] });
    const rest = seen(at(-3200));
    expect(rest.glass).toBeNull();
    expect(rest.digits.map(({ ch }) => ch).join('')).toBe('0:00');
    // The edge of the Earth is at 0.62 of the height.
    for (const { y, a } of rest.digits) {
      expect(y / 1080).toBeLessThan(0.55);
      expect(a).toBe(1);
    }
    expect(seen(at(-3200, { atZero: 'gone' })).digits).toEqual([]);
  });
});
