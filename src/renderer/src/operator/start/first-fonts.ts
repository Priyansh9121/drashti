import { BUNDLED_FAMILIES, SAMPLES } from '../../render/letters/fonts';

/**
 * The faces the operator window is first drawn in, asked for as its page starts: come after its first draw, they had
 * the computer's own fonts searched for each word they were to draw and then the whole window laid out again. The two
 * scripts of its own words, and every script in the weight its lists' small slides are drawn in; the rest is left to
 * preloadFonts, as each face read takes a few ms of an older computer.
 */
export function preloadFirstFonts(): void {
  for (const weight of [400, 700]) {
    void document.fonts.load(`${weight} 1em "Noto Sans"`);
    void document.fonts.load(`${weight} 1em "Noto Sans Gujarati"`, 'ક');
  }
  for (const family of BUNDLED_FAMILIES) void document.fonts.load(`500 1em "${family}"`, SAMPLES[family]);
  // An arrow is looked for in two more faces, and styled again with the whole window as each came.
  void document.fonts.load('500 1em "Noto Sans Gujarati"', '→');
}
