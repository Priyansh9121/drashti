/** Per-word / per-grapheme extents of live text. Pure: the caller supplies the width measure (px, CSS-measured in the view). */
export interface TextExtent29 {
  readonly text: string;
  /** UTF-16 offsets into the source string. */
  readonly start: number;
  readonly end: number;
  /** Left edge and width in the measure's unit; derived from the prefix so shaped runs (Gujarati) stay consistent. */
  readonly x: number;
  readonly width: number;
}
export type ExtentMode29 = 'word' | 'grapheme';

/** Whitespace-only and punctuation-only word segments are skipped; graphemes keep spaces out too (no cell for a gap). */
export function splitTextExtents29(
  text: string,
  mode: ExtentMode29,
  measure: (prefix: string) => number,
  locale = 'gu',
): TextExtent29[] {
  const segmenter = new Intl.Segmenter(locale, { granularity: mode });
  const out: TextExtent29[] = [];
  let prefix = '';
  for (const part of segmenter.segment(text)) {
    const before = prefix;
    prefix += part.segment;
    if (mode === 'word' ? !part.isWordLike : part.segment.trim() === '') continue;
    const start = part.index,
      end = start + part.segment.length;
    const x = measure(before),
      right = measure(prefix);
    out.push({ text: part.segment, start, end, x, width: Math.max(0, right - x) });
  }
  return out;
}
