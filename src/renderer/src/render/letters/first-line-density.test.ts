import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TextElement } from '../../../../shared/slides/model';
import { deckWordsShift, fontHeightsOf, useDeckWordsShift } from './first-line-shift';

/*
 * The first line of a deck's box while the screen's scaling is changed under it (alpha.31): in Windows' settings, or the
 * window comes to a screen of another scaling. It is worked out in the screen's own pixels, so it stood up to 1.5 px off
 * until the next slide. React's hooks are stood in for, as in font-arrivals-hook.test.ts: the units have no DOM.
 */
const react = vi.hoisted(() => {
  const drawAgain = { count: 0 };
  const stops = new Map<unknown, () => void>();
  return {
    drawAgain,
    leave: () => {
      for (const stop of stops.values()) stop();
      stops.clear();
    },
    hooks: {
      useState: (initial: unknown) => [initial, () => undefined],
      useRef: (initial: unknown) => ({ current: initial }),
      useEffect: () => undefined,
      useLayoutEffect: () => undefined,
      useMemo: (make: () => unknown) => make(),
      useSyncExternalStore: (hear: (changed: () => void) => () => void, now: () => unknown) => {
        if (!stops.has(hear))
          stops.set(
            hear,
            hear(() => (drawAgain.count += 1)),
          );
        return now();
      },
    },
  };
});
vi.mock('react', () => react.hooks);

const asked: { density: number; changed: () => void }[] = [];
/** The screen's scaling is another: Chromium says so to each question that was true and no longer is. */
function scaling(density: number): void {
  vi.stubGlobal('devicePixelRatio', density);
  for (const { changed } of asked.splice(0).filter((q) => q.density !== density)) changed();
}

beforeEach(() => {
  react.drawAgain.count = 0;
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/152.0.0.0' });
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('matchMedia', (query: string) => ({
    addEventListener: (_: string, changed: () => void) =>
      asked.push({ density: Number(/resolution: ([\d.]+)dppx/u.exec(query)?.[1]), changed }),
  }));
  const drawing = {
    font: '',
    measureText: () => ({ fontBoundingBoxAscent: 905.3, fontBoundingBoxDescent: 211.9 }),
  };
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => drawing }),
    fonts: { check: () => true },
  });
});
afterEach(() => {
  react.leave();
  vi.unstubAllGlobals();
});

const box = {
  id: 'placeholder',
  kind: 'text',
  frame: { x: 0, y: 0, width: 600, height: 400 },
  text: 'Placeholder',
  runs: [{ text: 'Placeholder', paragraph: { align: 'left', lineHeight: 1.8 } }],
  sourceShapeId: '7',
  style: {
    fontFamily: 'Arial',
    fontSize: (40 * 4) / 3,
    fontWeight: 400,
    color: '#000000',
    align: 'left',
    verticalAlign: 'top',
    lineHeight: 1.2,
    shadow: false,
  },
} as unknown as TextElement;

/** The box as a page draws it, once for each call. */
function Drawn(element: TextElement): number | undefined {
  return useDeckWordsShift(element);
}

it('is drawn again in its place each time the scaling changes', () => {
  expect(Drawn(box)).toBe(deckWordsShift(box, fontHeightsOf, 1));
  for (const [i, density] of [1.5, 2, 1].entries()) {
    scaling(density);
    expect(react.drawAgain.count, `asked to draw it again at ${String(density)}`).toBe(i + 1);
    expect(Drawn(box)).toBe(deckWordsShift(box, fontHeightsOf, density));
  }
  expect(deckWordsShift(box, fontHeightsOf, 2)).not.toBe(deckWordsShift(box, fontHeightsOf, 1));
});

it('asks nothing for a box made in Drashti, which stands where it is laid out', () => {
  const { sourceShapeId: _, ...own } = box;
  expect(Drawn(own as TextElement)).toBeUndefined();
  scaling(1.5);
  expect(react.drawAgain.count).toBe(0);
});
