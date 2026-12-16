/**
 * Captions' clause lines (captionClauseLines: the roll-up of the speaker's words, cut between letters where a word is
 * wider than a line) on an engine before Unicode 15.1, whose grapheme cutter splits a conjunct after its virama
 * (OldEngineSegmenter): a line never ends inside one (શ્|રી), at any line width, and the lines are Electron's. Main
 * cuts them on Electron 152 (ICU 78), which keeps a conjunct whole; joinConjuncts keeps it whole on any engine
 * (A30-TRIAGE-FOR-29 U2, sc-guj2's open issue 2). Words without a conjunct are cut as before (caption-clause-lines.test).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { captionClauseLines } from './caption-clause-lines';
import { ElectronSegmenter, OldEngineSegmenter, swapSegmenter } from './old-grapheme-engine-fixture';

/** Words run together, wider than a narrow line: a name, a place, a title as the engine hears them. */
const WORDS = [
  'શ્રીસ્વામિનારાયણ',
  'પ્રમુખસ્વામીમહારાજ',
  'અક્ષરપુરુષોત્તમ',
  'જ્ઞાનયજ્ઞ',
  'દ્વારકાધીશ',
  'श्रीक्षेत्रस्त्री',
];
const CLAUSES = [...WORDS, 'શ્રી ક્ષેત્રપાલ પ્રિય સત્સંગી', 'Shri શ્રી 2026 ok', WORDS.join(' ')];

/** A line that ends in a virama (or a virama and a ZWJ): a conjunct cut in two. */
const CUT_CONJUNCT = /[\u094d\u0acd]\u200d?$/u;

/** captionClauseLines as an engine cuts graphemes (it makes its cutter as it is called). */
const linesOn = (engine: unknown, text: string, max: number): string[] => {
  swapSegmenter(engine);
  try {
    return captionClauseLines(text, max);
  } finally {
    swapSegmenter(ElectronSegmenter);
  }
};

afterEach(() => {
  swapSegmenter(ElectronSegmenter);
});

describe('caption clause lines on an engine that splits conjuncts', () => {
  it('the stand-in engine splits શ્રી after its virama, as an older phone browser does', () => {
    const old = new OldEngineSegmenter(undefined, { granularity: 'grapheme' });
    expect(old.segment('શ્રી').map((s) => s.segment)).toEqual(['શ્', 'રી']);
  });

  it('never ends a line inside a conjunct, at every line width, and cuts where Electron does', () => {
    for (const text of CLAUSES)
      for (let max = 1; max <= Array.from(text).length + 1; max += 1) {
        const lines = linesOn(OldEngineSegmenter, text, max);
        for (const line of lines)
          expect(CUT_CONJUNCT.test(line), `${text}, ${String(max)} a line: "${line}"`).toBe(false);
        expect(lines, `${text}, ${String(max)} a line`).toEqual(linesOn(ElectronSegmenter, text, max));
      }
  });
});
