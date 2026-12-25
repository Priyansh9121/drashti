/*
 * For tests: Intl.Segmenter as a phone or tablet browser before Unicode 15.1 (an older Safari or Android WebView, ICU
 * before 74) cuts graphemes. Without rule GB9c it ends a grapheme after a virama (and a ZWJ) before a consonant, so a
 * Gujarati or Devanagari conjunct comes apart (શ્|રી). Electron 152 (ICU 78) keeps it whole. joinConjuncts
 * (lower-third-animations.ts) joins it again; these tests swap the stand-in in to check each place that cuts letters.
 */

/** The engine this process started with (Electron's, which keeps conjuncts whole). */
export const ElectronSegmenter = Intl.Segmenter;

/** Where an engine before Unicode 15.1 ends a grapheme: after a virama (and a ZWJ) before a consonant. */
const OLD_ENGINE_BREAK = /(?<=[\u094d\u0acd]\u200d?)(?=[\u0915-\u0939\u0a95-\u0ab9])/u;

/** Intl.Segmenter as such an engine cuts graphemes: conjuncts split. Words and sentences as Electron's. */
export class OldEngineSegmenter {
  private readonly real: Intl.Segmenter;
  private readonly grapheme: boolean;
  constructor(locales?: string | string[], options?: Intl.SegmenterOptions) {
    this.real = new ElectronSegmenter(locales, options);
    this.grapheme = (options?.granularity ?? 'grapheme') === 'grapheme';
  }
  segment(text: string): Intl.SegmentData[] {
    const all = [...this.real.segment(text)];
    if (!this.grapheme) return all;
    return all.flatMap((s) => {
      let index = s.index;
      return s.segment.split(OLD_ENGINE_BREAK).map((segment) => {
        const piece = { ...s, segment, index };
        index += segment.length;
        return piece;
      });
    });
  }
}

/** Put an engine in place of Intl.Segmenter (put ElectronSegmenter back after each test). */
export function swapSegmenter(segmenter: unknown): void {
  Object.defineProperty(Intl, 'Segmenter', { value: segmenter, writable: true, configurable: true });
}
