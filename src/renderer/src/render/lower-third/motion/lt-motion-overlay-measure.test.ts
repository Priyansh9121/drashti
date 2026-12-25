/**
 * measureLtBox29 on a fake layout (the unit project has no DOM): each UTF-16 code unit is ADVANCE px wide, so a
 * measured rect says exactly which characters it spans.
 * - A space is no letter: grapheme n is the view's letter unit n (cutIntoUnits), with no cell or dash in a word gap.
 * - Conjuncts stay whole on an engine before Unicode 15.1 (joinConjuncts), in the measure and in the letter units.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cutIntoUnits,
  joinConjuncts,
  LOWER_THIRD_ANIMATIONS,
} from '../../../../../shared/lower-thirds/designs/lower-third-animations';
import {
  ElectronSegmenter,
  OldEngineSegmenter,
  swapSegmenter,
} from '../../../../../shared/words/old-grapheme-engine-fixture';
import { tickerInScene } from '../../../../../shared/lower-thirds/motion/letters/ticker-in';
import { measureLtBox29 } from './lt-motion-overlay-29';

const ADVANCE = 4;
interface FakeLine {
  readonly text: string;
  readonly lang: string;
  readonly x: number;
  readonly y: number;
  readonly height: number;
}

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as unknown as DOMRectReadOnly;

/** A band of [data-lt-line] elements, one text node each, laid out at ADVANCE px per code unit. */
function fakeBand(lines: readonly FakeLine[], width = 1100, height = 208): HTMLElement {
  const elements = lines.map((line) => {
    const node = { data: line.text };
    let start = 0;
    let end = 0;
    const document = {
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
          start = offset;
        },
        setEnd: (_node: unknown, offset: number) => {
          end = offset;
        },
        getBoundingClientRect: () =>
          rect(line.x + start * ADVANCE, line.y, (end - start) * ADVANCE, line.height),
      }),
    };
    return {
      lang: line.lang,
      ownerDocument: document,
      getBoundingClientRect: () => rect(line.x, line.y, line.text.length * ADVANCE, line.height),
    };
  });
  return {
    querySelectorAll: (selector: string) => (selector === '[data-lt-line]' ? elements : []),
    getBoundingClientRect: () => rect(0, 0, width, height),
    offsetWidth: width,
    offsetHeight: height,
    clientWidth: width,
    clientHeight: height,
    clientLeft: 0,
    clientTop: 0,
  } as unknown as HTMLElement;
}

const LINES: readonly FakeLine[] = [
  { text: 'શ્રી ક્ષેત્રપાલ', lang: 'gu', x: 48, y: 24, height: 92 },
  { text: ' Evening  Assembly ', lang: 'en', x: 48, y: 128, height: 56 },
];

/** The view's letter units of one line, in order (cutIntoUnits, a letter animation). */
function letterUnits(text: string): string[] {
  const letter = LOWER_THIRD_ANIMATIONS.find((a) => a.unit === 'letter');
  if (!letter) throw new Error('no letter animation');
  return (cutIntoUnits([text], letter).pieces[0] ?? []).flatMap((p) => (p.unit === null ? [] : [p.text]));
}

beforeEach(() => {
  vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 });
});
afterEach(() => {
  vi.unstubAllGlobals();
  swapSegmenter(ElectronSegmenter);
});

describe('measureLtBox29: graphemes are letters', () => {
  it('measures no space as a grapheme: grapheme n is letter unit n', () => {
    const box = measureLtBox29(fakeBand(LINES), 1);
    expect(box.lines.map((line) => line.graphemes.length)).toEqual([5, 15]);
    // શ્રી|␠|ક્ષે|ત્ર|પા|લ: the space at code unit 4 has no rect; the clusters keep their own offsets.
    expect(box.lines[0]?.graphemes).toEqual([
      { x: 48, y: 24, width: 16, height: 92 },
      { x: 68, y: 24, width: 16, height: 92 },
      { x: 84, y: 24, width: 12, height: 92 },
      { x: 96, y: 24, width: 8, height: 92 },
      { x: 104, y: 24, width: 4, height: 92 },
    ]);
    LINES.forEach((line, l) => {
      const units = letterUnits(line.text);
      const graphemes = box.lines[l]?.graphemes ?? [];
      expect(graphemes.map((g) => g.width / ADVANCE)).toEqual(units.map((u) => u.length));
      // and each sits where its unit sits in the text
      let from = 0;
      units.forEach((unit, n) => {
        const at = line.text.indexOf(unit, from);
        from = at + unit.length;
        expect(graphemes[n]?.x, `${line.text}: unit ${String(n)} '${unit}'`).toBe(line.x + at * ADVANCE);
      });
    });
  });

  it('still measures whole words and the line box', () => {
    const box = measureLtBox29(fakeBand(LINES), 1);
    expect(box.lines[0]?.words).toEqual([
      { x: 48, y: 24, width: 16, height: 92 },
      { x: 68, y: 24, width: 40, height: 92 },
    ]);
    expect(box.lines[1]?.words.map((w) => w.width / ADVANCE)).toEqual([7, 8]);
    expect(box.lines[0]?.rect).toEqual({ x: 48, y: 24, width: 15 * ADVANCE, height: 92 });
    expect([box.width, box.height, box.px]).toEqual([1100, 208, 1]);
  });
});

describe('conjuncts stay whole on an engine before Unicode 15.1 (joinConjuncts)', () => {
  /** Segments in a row from their texts. */
  const run = (parts: readonly string[]) => {
    let index = 0;
    return parts.map((segment) => {
      const s = { index, segment };
      index += segment.length;
      return s;
    });
  };
  const joined = (parts: readonly string[]) => joinConjuncts(run(parts)).map((s) => s.segment);

  it('joins a cluster ending in a virama to the consonant cluster after it, and nothing else', () => {
    expect(joined(['શ્', 'રી'])).toEqual(['શ્રી']);
    expect(joined(['ક્', 'ષે', 'ત્', 'ર', 'પા', 'લ'])).toEqual(['ક્ષે', 'ત્ર', 'પા', 'લ']);
    expect(joined(['સ્', 'ત્', 'રી'])).toEqual(['સ્ત્રી']);
    expect(joined(['स्', 'त्', 'री'])).toEqual(['स्त्री']);
    // ZWJ keeps the half form in the conjunct; ZWNJ asks for the explicit virama, which stays on its own base.
    expect(joined(['ક્\u200d', 'ષ'])).toEqual(['ક્\u200dષ']);
    expect(joined(['ક્\u200c', 'ષ'])).toEqual(['ક્\u200c', 'ષ']);
    // A virama before a space, a digit or a Latin letter stays where it is.
    expect(joined(['ક્', ' ', 'ષ'])).toEqual(['ક્', ' ', 'ષ']);
    expect(joined(['ક્', '2', 'k'])).toEqual(['ક્', '2', 'k']);
    // A joined cluster keeps its own start.
    expect(joinConjuncts(run(['સ', 'ભ્', 'યા'])).map((s) => [s.index, s.segment])).toEqual([
      [0, 'સ'],
      [1, 'ભ્યા'],
    ]);
  });

  it('changes nothing where the engine keeps conjuncts (Electron)', () => {
    for (const text of [
      'શ્રી ક્ષેત્રપાલ',
      'દ્વારકાધીશ',
      'સ્ત્રી ધર્મ',
      'ક્\u200dષ ક્\u200cષ',
      'Shri શ્રી 2026',
    ]) {
      const real = [...new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(text)];
      expect(joinConjuncts(real), text).toEqual(real);
    }
  });

  it('the stand-in engine does split conjuncts, as such an engine does', () => {
    swapSegmenter(OldEngineSegmenter);
    const cut = [...new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment('શ્રી ક્ષેત્રપાલ')];
    expect(cut.map((s) => s.segment)).toEqual(['શ્', 'રી', ' ', 'ક્', 'ષે', 'ત્', 'ર', 'પા', 'લ']);
  });

  it("keeps the view's letter units whole there (cutIntoUnits)", async () => {
    const want = LINES.map((line) => letterUnits(line.text));
    expect(want[0]).toEqual(['શ્રી', 'ક્ષે', 'ત્ર', 'પા', 'લ']);
    swapSegmenter(OldEngineSegmenter);
    vi.resetModules();
    const fresh = await import('../../../../../shared/lower-thirds/designs/lower-third-animations');
    const letter = fresh.LOWER_THIRD_ANIMATIONS.find((a) => a.unit === 'letter');
    if (!letter) throw new Error('no letter animation');
    const units = fresh
      .cutIntoUnits(
        LINES.map((line) => line.text),
        letter,
      )
      .pieces.map((pieces) => pieces.flatMap((p) => (p.unit === null ? [] : [p.text])));
    expect(units).toEqual(want);
  });

  it('measures the same whole clusters there (measureLtBox29)', () => {
    const real = measureLtBox29(fakeBand(LINES), 1);
    swapSegmenter(OldEngineSegmenter);
    expect(measureLtBox29(fakeBand(LINES), 1)).toEqual(real);
  });
});

describe('ticker-in: its nodes follow the text, never the box (A023)', () => {
  // ticker-in draws a pair of flaps per role word. The view builds its nodes from the measured box, so a box change
  // (a resize, a font that lands, a band across the slide) must not change their ids, or the overlay would rebuild
  // its nodes mid-motion: one rect per word-like segment, wherever the words land, so the count is the text's.
  const ids = (role: string, width: number, height: number, x: number, y: number, px: number) =>
    tickerInScene({
      box: measureLtBox29(
        fakeBand(
          [
            { text: 'Placeholder name', lang: 'en', x, y, height: height * 0.45 },
            { text: role, lang: 'en', x: x + 12, y: y + height * 0.5, height: height * 0.3 },
          ],
          width,
          height,
        ),
        px,
      ),
      movement: 'bold',
      reduced: false,
    }).map((node) => node.id);
  const role = ' Evening  Assembly, hall two ';

  it('the same ids for one text on every box', () => {
    const wide = ids(role, 1100, 208, 48, 24, 1);
    expect(wide).toEqual(['p0-0', 'p1-0', 'p0-1', 'p1-1', 'p0-2', 'p1-2', 'p0-3', 'p1-3', 'p2', 'p2-h']);
    for (const [width, height, x, y, px] of [
      [640, 160, 20, 10, 0.5],
      [2200, 416, 96, 48, 2],
      [1100, 300, 0, 0, 1],
    ] as const)
      expect(ids(role, width, height, x, y, px)).toEqual(wide);
  });

  it('a text with no word to measure keeps one pair on every box; another text, its own count', () => {
    expect(ids(' — ', 1100, 208, 48, 24, 1)).toEqual(['p0-0', 'p1-0', 'p2', 'p2-h']);
    expect(ids(' — ', 640, 160, 20, 10, 0.5)).toEqual(['p0-0', 'p1-0', 'p2', 'p2-h']);
    expect(ids('Hall', 1100, 208, 48, 24, 1)).toEqual(['p0-0', 'p1-0', 'p2', 'p2-h']);
  });
});
