/**
 * SlideView's letter reveal (phase2-graphemes: graphemeUnits, drawn by Phase2TextUnits) on a phone's or tablet's
 * browser before Unicode 15.1, whose grapheme cutter splits a conjunct after its virama (OldEngineSegmenter). The
 * web viewer and the remote draw slides with SlideView there: each letter is still a whole conjunct, as on Electron.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ElectronSegmenter,
  OldEngineSegmenter,
  swapSegmenter,
} from '../../../../shared/words/old-grapheme-engine-fixture';
import { Phase2TextUnits } from './phase2-text-units';
import { graphemeUnits } from './reveal';

const TEXTS: readonly [text: string, locale: string][] = [
  ['શ્રી ક્ષેત્રપાલ', 'gu'],
  ['શ્રી સ્વામિનારાયણ', 'gu'],
  ['પ્રિય સત્સંગી', 'gu'],
  ['દ્રુપદ સ્ત્રી', 'gu'],
  ['श्री क्षेत्र स्त्री', 'hi'],
  ['Shri શ્રી 2026', 'gu'],
];

const rawCut = (text: string, locale: string) =>
  [...new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);

afterEach(() => {
  swapSegmenter(ElectronSegmenter);
});

describe("SlideView's letter reveal on a browser that splits conjuncts", () => {
  it('the stand-in engine does split each of these texts, so the checks below have something to join', () => {
    for (const [text, locale] of TEXTS) {
      const electron = rawCut(text, locale);
      swapSegmenter(OldEngineSegmenter);
      expect(rawCut(text, locale).length, text).toBeGreaterThan(electron.length);
      swapSegmenter(ElectronSegmenter);
    }
  });

  it('cuts the same whole letters there as Electron does (graphemeUnits)', () => {
    expect(graphemeUnits('શ્રી ક્ષેત્રપાલ', 'gu')).toEqual(['શ્રી', ' ', 'ક્ષે', 'ત્ર', 'પા', 'લ']);
    for (const [text, locale] of TEXTS) {
      const electron = graphemeUnits(text, locale);
      expect(electron.join(''), text).toBe(text);
      swapSegmenter(OldEngineSegmenter);
      expect(graphemeUnits(text, locale), text).toEqual(electron);
      swapSegmenter(ElectronSegmenter);
    }
  });

  it('draws the same letter faces there (Phase2TextUnits, unit grapheme)', () => {
    const faces = (html: string) =>
      [...html.matchAll(/data-reveal-grapheme=""[^>]*>([^<]*)<\/span>/gu)].map((m) => m[1]);
    expect(
      faces(renderToStaticMarkup(<Phase2TextUnits text="શ્રી ક્ષેત્રપાલ" locale="gu" unit="grapheme" />)),
    ).toEqual(['શ્રી', 'ક્ષે', 'ત્ર', 'પા', 'લ']);
    for (const [text, locale] of TEXTS) {
      const electron = renderToStaticMarkup(<Phase2TextUnits text={text} locale={locale} unit="grapheme" />);
      swapSegmenter(OldEngineSegmenter);
      const phone = renderToStaticMarkup(<Phase2TextUnits text={text} locale={locale} unit="grapheme" />);
      swapSegmenter(ElectronSegmenter);
      expect(phone, text).toBe(electron);
      expect(phone.replace(/<[^>]*>/gu, ''), text).toBe(text);
    }
  });
});
