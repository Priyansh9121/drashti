/**
 * reportLetters (the problem report's letter count and its limits) on a browser before Unicode 15.1, whose grapheme
 * cutter splits a conjunct after its virama (OldEngineSegmenter): a conjunct still counts as one letter, as on
 * Electron. report.ts makes its segmenter once, so the stand-in gets it imported again (vi.resetModules).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ElectronSegmenter, OldEngineSegmenter, swapSegmenter } from './old-grapheme-engine-fixture';
import { draftProblem, REPORT_LIMITS, reportLetters } from '../help/report';

const TEXTS = [
  'શ્રી ક્ષેત્રપાલ',
  'પ્રિય સત્સંગી દ્રુપદ',
  'अक्षर क्षेत्र स्त्री',
  'ક્ષ😀a',
  'Shri શ્રી 2026 ok 👍🏽',
];

/** report.ts as a phone's old browser runs it. */
async function phoneReport() {
  swapSegmenter(OldEngineSegmenter);
  vi.resetModules();
  return import('../help/report');
}

const draft = (what: string) => ({ features: [{ name: 'Placeholder feature', what, expected: '' }] });

afterEach(() => {
  swapSegmenter(ElectronSegmenter);
  vi.resetModules();
});

describe('the report’s letters on a browser that splits conjuncts', () => {
  it('the stand-in engine does split them, so a plain count there would count શ્રી ક્ષેત્રપાલ as 9', () => {
    swapSegmenter(OldEngineSegmenter);
    expect([
      ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment('શ્રી ક્ષેત્રપાલ'),
    ]).toHaveLength(9);
  });

  it('counts each conjunct as one letter there, as Electron does', async () => {
    expect(reportLetters('શ્રી ક્ષેત્રપાલ')).toBe(6);
    expect(reportLetters('ક્ષ😀a')).toBe(3);
    const electron = TEXTS.map((text) => reportLetters(text));
    const phone = await phoneReport();
    expect(phone.reportLetters('શ્રી ક્ષેત્રપાલ')).toBe(6);
    expect(TEXTS.map((text) => phone.reportLetters(text))).toEqual(electron);
  });

  it('lets as many conjuncts through the limit there as on Electron, and no more', async () => {
    const atLimit = draft('ક્ષ'.repeat(REPORT_LIMITS.whatLetters));
    const over = draft('ક્ષ'.repeat(REPORT_LIMITS.whatLetters + 1));
    expect(draftProblem(atLimit)).toBeNull();
    expect(draftProblem(over)).toMatch(/at most 2,000 letters/u);
    const phone = await phoneReport();
    expect(phone.draftProblem(atLimit)).toBeNull();
    expect(phone.draftProblem(over)).toBe(draftProblem(over));
  });
});
