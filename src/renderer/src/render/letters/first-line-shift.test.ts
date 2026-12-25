import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FontHeights } from '../../../../shared/messages-and-timers/first-line';
import type { TextElement, TextRun } from '../../../../shared/slides/model';
import { deckWordsShift, layoutDensity } from './first-line-shift';

/*
 * X20 (h-run6, Session 59): how far a deck box's words move so that its first line sits where PowerPoint puts it
 * (shared/messages-and-timers/first-line.ts, from real-PowerPoint run 6): worked out from the box's own lines as the screens lay them out.
 */
const ARIAL: FontHeights = { ascent: 0.9053, descent: 0.2119 };
const heights = (family: string): FontHeights | null => (family.includes('Arial') ? ARIAL : null);
/** 40 pt in Drashti's slide pixels (4/3 a point). */
const SIZE = (40 * 4) / 3;

function box(paragraph: TextRun['paragraph'], more: Partial<TextElement> = {}, lines = 2): TextElement {
  const runs: TextRun[] = Array.from({ length: lines }, (_, i) => ({
    text: i < lines - 1 ? `Line ${String(i + 1)}\n` : `Line ${String(i + 1)}`,
    size: SIZE,
    ...(paragraph ? { paragraph } : {}),
  }));
  return {
    id: 'placeholder',
    kind: 'text',
    frame: { x: 0, y: 0, width: 600, height: 400 },
    text: runs.map((r) => r.text).join(''),
    runs,
    sourceShapeId: '7',
    style: {
      fontFamily: 'Arial',
      fontSize: SIZE,
      fontWeight: 400,
      color: '#000000',
      align: 'left',
      verticalAlign: 'top',
      lineHeight: 1.2,
      shadow: false,
    },
    ...more,
  } as TextElement;
}

describe('a deck box’s words moved to PowerPoint’s first line (X20)', () => {
  it('moves 150% lines down by what CSS’s half leading leaves out', () => {
    // PowerPoint: 54 pt below the words' top (72 px). Chromium: the font's heights in whole pixels (48 and 11 at 53.33
    // px), half the leading rounded down: (96 - 59) / 2 = 18, so the baseline at 66 px.
    expect(deckWordsShift(box({ align: 'left', lineHeight: 1.8 }), heights)).toBeCloseTo(72 - 66, 3);
  });

  it('moves single-spaced lines a little, and lines set exactly in points by their own height', () => {
    // Single: PowerPoint 1.2 x 0.9053 / 1.1172 of the size (51.86 px); Chromium (64 - 59) / 2 rounded down + 48 = 50.
    expect(deckWordsShift(box({ align: 'left', lineHeight: 1.2 }), heights)).toBeCloseTo(51.86 - 50, 1);
    // Exactly 36 pt (48 px): PowerPoint loses the cut above the baseline, though never above three quarters of the
    // line (here 36 px, just below the single line's part below: 48 - 12.14).
    const exact = deckWordsShift(box({ align: 'left', lineHeightPx: 48 }), heights) ?? Number.NaN;
    expect(exact).toBeCloseTo(Math.max(0.75 * 48, 48 - 0.2276 * SIZE) - (Math.floor((48 - 59) / 2) + 48), 1);
  });

  it('moves a box anchored at the bottom by its last line, and one at the middle halfway', () => {
    const top = deckWordsShift(box({ align: 'left', lineHeight: 1.8 }), heights) ?? Number.NaN;
    const bottom =
      deckWordsShift(
        box(
          { align: 'left', lineHeight: 1.8 },
          { style: { ...box(undefined).style, verticalAlign: 'bottom' } },
        ),
        heights,
      ) ?? Number.NaN;
    // At the bottom PowerPoint ends the last line with the single line's part below (0.2276 of the size): 96 - 12.14.
    expect(bottom).toBeCloseTo(96 - 0.2276 * SIZE - 66, 1);
    const middle =
      deckWordsShift(
        box(
          { align: 'left', lineHeight: 1.8 },
          { style: { ...box(undefined).style, verticalAlign: 'middle' } },
        ),
        heights,
      ) ?? Number.NaN;
    expect(middle).toBeCloseTo((top + bottom) / 2, 3);
  });

  it('leaves a box made in Drashti, one without a deck’s paragraphs and one set vertically as they are', () => {
    const { sourceShapeId: _id, ...own } = box({ align: 'left', lineHeight: 1.8 });
    expect(deckWordsShift(own as TextElement, heights)).toBeUndefined();
    expect(deckWordsShift(box(undefined), heights)).toBeUndefined();
    const vertical = box(
      { align: 'left', lineHeight: 1.8 },
      { style: { ...box(undefined).style, writingMode: 'vertical-rl' } },
    );
    expect(deckWordsShift(vertical, heights)).toBeUndefined();
    // A font this page cannot measure: drawn as it always was.
    expect(
      deckWordsShift(
        box(
          { align: 'left', lineHeight: 1.8 },
          { style: { ...box(undefined).style, fontFamily: 'Placeholder' } },
        ),
        () => null,
      ),
    ).toBeUndefined();
  });

  it('moves them by what a Retina or scaled screen draws, and exactly as before on one of a pixel each', () => {
    // 150% lines at 53.33 px: twice as fine, the font's heights are 97 and 23 px of 192: the baseline at 66.5 px, not 66.
    const at = (density?: number) =>
      deckWordsShift(box({ align: 'left', lineHeight: 1.8 }), heights, density) ?? Number.NaN;
    expect(at(2)).toBeCloseTo(72 - 66.5, 3);
    expect(at(1)).toBe(at());
  });
});

describe('how fine the page lays its lines out (alpha.31)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const CHROMIUM =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Electron/44.4.5 Safari/537.36';
  const SAFARI =
    'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

  it.each([
    ['Drashti’s own window on a Retina screen', CHROMIUM, 2, 2],
    ['on an ordinary screen', CHROMIUM, 1, 1],
    ['on Windows at 150%', CHROMIUM, 1.5, 1.5],
    ['a page that knows of none', CHROMIUM, 0, 1],
    ['an iPad’s Safari, which rounds in the page’s own', SAFARI, 2, 1],
  ])('%s', (_, userAgent, devicePixelRatio, density) => {
    vi.stubGlobal('navigator', { userAgent });
    vi.stubGlobal('devicePixelRatio', devicePixelRatio);
    expect(layoutDensity()).toBe(density);
  });

  it('is one where there is no page', () => {
    vi.stubGlobal('navigator', undefined);
    vi.stubGlobal('devicePixelRatio', undefined);
    expect(layoutDensity()).toBe(1);
  });
});
