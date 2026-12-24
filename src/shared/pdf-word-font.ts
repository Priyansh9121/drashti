import type { Lang } from './model';
import { scriptOf } from './text-runs';

/**
 * PDF subsets are not installed fonts. Editable words use the same bundled fonts on every output and in print: letters
 * with feet, as Times New Roman and KrishnaUni have, where the PDF's have them.
 */
export function pdfWordFont(words: string, serif = false): { family: string; lang: Lang } {
  const script = scriptOf(words);
  return {
    family: serif
      ? 'Noto Serif'
      : script === 'gu'
        ? 'Noto Sans Gujarati'
        : script === 'hi'
          ? 'Noto Sans Devanagari'
          : 'Noto Sans',
    // A PDF supplies a script, not an English/transliteration track. Keep every bundled script in its fallback stack.
    lang: script === 'gu' ? 'gu' : script === 'hi' ? 'hi' : 'en',
  };
}

/** How far under the top of a line as high as its letters these fonts write (their own ascent and descent). */
export const pdfWordBaseline = (family: string | null): number =>
  /^Noto (Sans|Serif)$/u.test(family ?? '') ? 0.888 : 0.744;

/** The name of words that are only a picture of the page: they are in none of the letters Drashti has. */
export const WORDS_AS_PRINTED = 'Words as printed';
export const WORDS_STAY =
  'Drashti cannot read these printed letters for sure. Write the line anew in their place, or leave them as they are.';
