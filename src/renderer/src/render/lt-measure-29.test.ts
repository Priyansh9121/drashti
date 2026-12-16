/**
 * E119 / E158: the view measures ink boxes (lt-measure-29.ts), on a fake layout and a fake canvas (the unit project has
 * no DOM). Each UTF-16 code unit is ADVANCE px wide and every advance box is the line font's height (ascent 70,
 * descent 22: 92 px), as Chromium lays a line out in its first font; the canvas gives each cluster's real ink, as a
 * fallback face draws it, below and above that height. The view takes in the raster's fringe: a pixel round each
 * outline.
 * THE RULE: every cluster's ink lies in the grapheme rect it is drawn in (a row's rects share the row's ink span in
 * y, and keep their advance in x), the words hold their clusters, and measureTextInk29 is the union of the ink.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { measureLtBox29, measureTextInk29 } from './lt-measure-29';

const ADVANCE = 4;
const ASCENT = 70;
const DESCENT = 22;
interface FakeLine {
  readonly text: string;
  readonly lang: string;
  readonly x: number;
  readonly y: number;
}
/** A cluster's ink against its pen position and baseline, as canvas measureText gives it. */
interface Ink {
  readonly left: number;
  readonly right: number;
  readonly ascent: number;
  readonly descent: number;
}

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as unknown as DOMRectReadOnly;

/** A band of [data-lt-line] elements, one text node each, a computed style and a canvas that measures `inks`. */
function fakeBand(lines: readonly FakeLine[], inks: Readonly<Record<string, Ink>> | null): HTMLElement {
  const fonts: string[] = [];
  const context = {
    font: '',
    measureText: (segment: string) => {
      fonts.push(context.font);
      const ink = inks?.[segment] ?? { left: 0, right: segment.length * ADVANCE, ascent: 50, descent: 0 };
      return {
        width: segment.length * ADVANCE,
        actualBoundingBoxLeft: ink.left,
        actualBoundingBoxRight: ink.right,
        actualBoundingBoxAscent: ink.ascent,
        actualBoundingBoxDescent: ink.descent,
        fontBoundingBoxAscent: ASCENT,
        fontBoundingBoxDescent: DESCENT,
      };
    },
  };
  let range = { start: 0, end: 0, line: lines[0] };
  const elements = lines.map((line) => {
    const element = {
      lang: line.lang,
      getAttribute: (name: string) => (name === 'lang' ? line.lang : null),
      closest: () => element,
      getBoundingClientRect: () => rect(line.x, line.y, line.text.length * ADVANCE, 92),
      querySelectorAll: () => [],
      style: { transform: '' },
    };
    const node = { data: line.text, parentElement: element };
    const document = {
      defaultView: inks
        ? {
            getComputedStyle: () => ({
              fontStyle: 'normal',
              fontVariantCaps: 'normal',
              fontWeight: '700',
              fontSize: '64px',
              fontFamily: 'Montserrat, "Noto Sans Gujarati"',
            }),
          }
        : null,
      createElement: () => ({ getContext: () => (inks ? context : null) }),
      createTreeWalker: () => {
        let walked = false;
        return {
          nextNode: () => {
            if (walked) return null;
            walked = true;
            return node;
          },
        };
      },
      createRange: () => ({
        setStart: (_node: unknown, offset: number) => {
          range = { ...range, start: offset, line };
        },
        setEnd: (_node: unknown, offset: number) => {
          range = { ...range, end: offset };
        },
        getBoundingClientRect: () =>
          rect(line.x + range.start * ADVANCE, line.y, (range.end - range.start) * ADVANCE, ASCENT + DESCENT),
      }),
    };
    return { ...element, ownerDocument: document };
  });
  const doc = elements[0]?.ownerDocument;
  return {
    ownerDocument: doc,
    querySelectorAll: (selector: string) => (selector === '[data-lt-line]' ? elements : []),
    getBoundingClientRect: () => rect(0, 0, 1100, 208),
    offsetWidth: 1100,
    offsetHeight: 208,
    clientWidth: 1100,
    clientHeight: 208,
    clientLeft: 0,
    clientTop: 0,
    lang: '',
  } as unknown as HTMLElement;
}

// A Gujarati line in Montserrat: Noto Sans Gujarati draws it. 'ત્ર' hangs 30 px below the baseline (8 past the
// line font's descent), the reph of 'શ્રી' rises 75 above it (5 past the ascent) and starts 2 px left of its pen.
const NAME: FakeLine = { text: 'શ્રી ક્ષેત્રપાલ', lang: 'gu', x: 48, y: 24 };
const INKS: Readonly<Record<string, Ink>> = {
  શ્રી: { left: 2, right: 15, ascent: 75, descent: 0 },
  ક્ષે: { left: 0, right: 16, ascent: 60, descent: 4 },
  ત્ર: { left: -1, right: 11, ascent: 50, descent: 30 },
  પા: { left: 0, right: 8, ascent: 50, descent: 0 },
  // The row's last cluster reaches 3 px past its advance: nothing is beside it, it grows that far.
  લ: { left: 0, right: 7, ascent: 50, descent: 0 },
};

beforeEach(() => {
  vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('measureLtBox29 measures ink boxes (E119)', () => {
  it("pads the row by exactly its ink past the line font's height, and keeps each advance in x", () => {
    const box = measureLtBox29(fakeBand([NAME], INKS), 1);
    // Advance boxes 24..116; the baseline is 70 below their top (94): ink from 94 - 75 = 19 to 94 + 30 = 124, and a
    // pixel of fringe round it: 18..125.
    const y = 18;
    const height = 125 - 18;
    expect(box.lines[0]?.graphemes).toEqual([
      // the row's start: its own ink (46, less the fringe); before the space: its advance (the ink stops at 64)
      { x: 45, y, width: 19, height },
      // after the space: into half of it by its ink (67); before 'ત્ર', touching: its advance
      { x: 67, y, width: 17, height },
      { x: 84, y, width: 12, height },
      { x: 96, y, width: 8, height },
      // the row's end: its own ink (111, and the fringe)
      { x: 104, y, width: 8, height },
    ]);
    expect(box.lines[0]?.words).toEqual([
      { x: 45, y, width: 19, height },
      { x: 67, y, width: 45, height },
    ]);
    // The line's own box is the layout's, as before.
    expect(box.lines[0]?.rect).toEqual({ x: 48, y: 24, width: 60, height: 92 });
  });

  it('THE RULE: every cluster ink lies in the grapheme rect over it, on its row', () => {
    const box = measureLtBox29(fakeBand([NAME], INKS), 1);
    const graphemes = box.lines[0]?.graphemes ?? [];
    let at = 0;
    const clusters = ['શ્રી', 'ક્ષે', 'ત્ર', 'પા', 'લ'];
    for (const seg of clusters) {
      at = NAME.text.indexOf(seg, at);
      const pen = NAME.x + at * ADVANCE;
      const ink = INKS[seg];
      if (!ink) throw new Error(seg);
      const baseline = NAME.y + ASCENT;
      const [x0, x1, y0, y1] = [
        pen - ink.left,
        pen + ink.right,
        baseline - ink.ascent,
        baseline + ink.descent,
      ];
      for (let x = x0; x <= x1; x += 0.5) {
        const holder = graphemes.find((g) => g.x <= x && g.x + g.width >= x);
        expect(holder, `${seg} at x ${String(x)}`).toBeDefined();
        if (holder) {
          expect(holder.y, seg).toBeLessThanOrEqual(y0);
          expect(holder.y + holder.height, seg).toBeGreaterThanOrEqual(y1);
        }
      }
      at += seg.length;
    }
  });

  it("measures each cluster in its element's computed font", () => {
    const band = fakeBand([NAME], INKS);
    const doc = (band as unknown as { ownerDocument: { createElement: () => { getContext: () => unknown } } })
      .ownerDocument;
    const context = doc.createElement().getContext() as { font: string };
    measureLtBox29(band, 1);
    expect(context.font).toBe('normal 700 64px Montserrat, "Noto Sans Gujarati"');
  });

  it('without a canvas or computed styles the rects are the advance boxes, as before', () => {
    const box = measureLtBox29(fakeBand([NAME], null), 1);
    expect(box.lines[0]?.graphemes.map((g) => [g.x, g.y, g.width, g.height])).toEqual([
      [48, 24, 16, 92],
      [68, 24, 16, 92],
      [84, 24, 12, 92],
      [96, 24, 8, 92],
      [104, 24, 4, 92],
    ]);
  });
});

describe('measureTextInk29: where the words are drawn (E158)', () => {
  it("is the union of the clusters' real ink, in the frame's pixels", () => {
    const band = fakeBand([NAME], INKS);
    // x from 'શ્રી' (48 - 2) to 'લ' (104 + 7); y from the reph (19) to the tail (124); a pixel of fringe round it.
    expect(measureTextInk29(band)).toEqual({ x: 45, y: 18, width: 67, height: 107 });
  });

  it('is null where nothing can be measured', () => {
    expect(measureTextInk29(fakeBand([NAME], null))).toBeNull();
  });
});
