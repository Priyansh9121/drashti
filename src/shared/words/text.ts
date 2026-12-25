/** "1 slide", "2 slides", "1,200 presentations": never "slide(s)" (Session 25). */
export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** "Slide 3 has", "Slides 3, 7 and 12 have", past ten of them "… and 40 more have": the slides a report speaks of. */
export function slidesHave(numbers: readonly number[]): string {
  const named = numbers.slice(0, 10).map(String);
  if (numbers.length > named.length)
    named.push(`${(numbers.length - named.length).toLocaleString('en')} more`);
  return numbers.length === 1
    ? `Slide ${named[0] ?? ''} has`
    : `Slides ${new Intl.ListFormat('en-GB').format(named)} have`;
}

let segmenter: Intl.Segmenter | null | undefined;
/**
 * Letters as people see them (a conjunct, a letter with its vowel sign or accent, an emoji): one each. Made when first
 * asked for: making it reads Chromium's own letter tables, a wait every window and Main had at each start (alpha.31).
 */
export const letters = (): Intl.Segmenter | null =>
  (segmenter ??=
    typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null);

/** Hebrew, Arabic and the other scripts read from right to left. */
const RIGHT_TO_LEFT =
  /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]|[\u{10800}-\u{10fff}]|[\u{1e800}-\u{1efff}]/u;
export const readsRightToLeft = (text: string): boolean => RIGHT_TO_LEFT.test(text);

/** A virama (Devanagari, Gujarati, Gurmukhi, Kannada, Sinhala), with or without a ZWJ after it, ending a cluster... */
const VIRAMA_END = /[\u094d\u0acd\u0a4d\u0ccd\u0dca]\u200d?$/u;
/** ...and a consonant of theirs at the start of the next one. */
const CONSONANT_START =
  /^[\u0915-\u0939\u0958-\u095f\u0978-\u097f\u0a95-\u0ab9\u0af9\u0a15-\u0a39\u0a59-\u0a5e\u0c95-\u0cb9\u0cde\u0d9a-\u0dc6]/u;
/** Tamil's two written as one letter (க்ஷ, and ஸ்ரீ or ஶ்ரீ, Shri), as they come cut; its other pairs keep their dot. */
const TAMIL_ONE = /க்\|ஷ|[ஸஶ]்\|ரீ/u;

/**
 * Grapheme segments with every conjunct whole. An engine before Unicode 15.1 (GB9c; ICU 74 and older: an older
 * Safari or Android WebView on a phone or tablet showing the stage display) splits a conjunct after its virama
 * (શ્|રી, ક્|ષે); this joins a cluster that ends in a virama (or virama + ZWJ) to the consonant cluster after it.
 * A ZWNJ after a virama asks for the explicit virama, so that pair stays apart; a virama before a space stays on its
 * own cluster. On an engine that keeps conjuncts (Electron 152) it changes only the scripts GB9c leaves out: Gurmukhi,
 * Kannada, Sinhala and Tamil.
 */
export function joinConjuncts<S extends { readonly index: number; readonly segment: string }>(
  segments: Iterable<S>,
): S[] {
  const out: S[] = [];
  for (const s of segments) {
    const last = out[out.length - 1];
    if (
      last &&
      ((VIRAMA_END.test(last.segment) && CONSONANT_START.test(s.segment)) ||
        TAMIL_ONE.test(`${last.segment}|${s.segment}`))
    )
      out[out.length - 1] = { ...last, segment: last.segment + s.segment };
    else out.push(s);
  }
  return out;
}

/** The first letter of some words, whole: a conjunct or a letter with its vowel sign is one. */
export function firstLetter(text: string): string {
  const cutter = letters();
  const start = text.trimStart().slice(0, 24);
  return (cutter ? joinConjuncts(cutter.segment(start))[0]?.segment : Array.from(start)[0]) ?? '';
}

/**
 * Words cut to at most `max` UTF-16 units, what a string's length and every limit in Drashti count, never
 * inside a letter (Sessions 31–36, I18N-5): a Gujarati or Hindi conjunct (ક્ષ, क्ष), a vowel sign, an accent
 * or an emoji is kept whole or left out whole, on a phone's browser before Unicode 15.1 too (joinConjuncts).
 * Words that fit come back as they are; `ending` (an ellipsis) is added, inside the limit, only when something
 * was cut.
 */
export function cutText(text: string, max: number, ending = ''): string {
  if (text.length <= max) return text;
  const room = Math.max(0, max - ending.length);
  const cutter = letters();
  if (!cutter) return `${cutByMarks(text, room)}${ending}`;
  let out = '';
  // Only as far as the cut and the letter after it, which says whether one ends there: a talk is long.
  for (const { segment } of joinConjuncts(cutter.segment(text.slice(0, room + 2)))) {
    if (out.length + segment.length > room) break;
    out += segment;
  }
  return `${out}${ending}`;
}

/** A mark that belongs to the letter before it: a vowel sign or accent, a virama, ZWJ or ZWNJ. */
const MARK = /^[\p{M}\u200c\u200d]$/u;
/** What ties the letter after it to the one before: a Devanagari or Gujarati virama, ZWJ or ZWNJ. */
const TIE = /^[\u094d\u0acd\u200c\u200d]$/u;

/**
 * cutText where a browser has no Intl.Segmenter (an older phone's): whole code points, then back to where
 * neither a mark after the cut nor a virama or joiner before it ties two letters together.
 */
export function cutByMarks(text: string, room: number): string {
  const points = Array.from(text);
  let n = 0;
  let length = 0;
  while (n < points.length && length + (points[n] ?? '').length <= room) {
    length += (points[n] ?? '').length;
    n += 1;
  }
  while (n > 0 && (MARK.test(points[n] ?? '') || TIE.test(points[n - 1] ?? ''))) n -= 1;
  return points.slice(0, n).join('');
}
