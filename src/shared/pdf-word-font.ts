import type { Lang } from './model';
import { scriptOf } from './text-runs';

/** PDF subsets are not installed fonts. Editable words use the same bundled fonts on every output and in print. */
export function pdfWordFont(words: string): { family: string; lang: Lang } {
  const script = scriptOf(words);
  return {
    family: script === 'gu' ? 'Noto Sans Gujarati' : script === 'hi' ? 'Noto Sans Devanagari' : 'Noto Sans',
    // A PDF supplies a script, not an English/transliteration track. Keep every bundled script in its fallback stack.
    lang: script === 'gu' ? 'gu' : script === 'hi' ? 'hi' : 'en',
  };
}

/** The name of words that are only a picture of the page: they are in none of the letters Drashti has. */
export const WORDS_AS_PRINTED = 'Words as printed';
export const WORDS_STAY = 'These letters cannot be typed over safely. You can cover, move or delete them.';
