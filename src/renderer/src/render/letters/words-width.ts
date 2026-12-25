import type { TextElement } from '../../../../shared/slides/model';
import { fontFamilyFor } from './fonts';

let pen: CanvasRenderingContext2D | null | undefined;

/** How wide a text box's words are on one line, as this window's letters are; 0 where nothing can be measured. */
export function widthOfWords({ text, runs, style, lang }: TextElement): number {
  if (pen === undefined)
    pen = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  const ink = pen;
  if (!ink) return 0;
  // Measured large, as a canvas's own size is rounded to whole pixels in places.
  const scale = 200 / style.fontSize;
  let width = 0;
  for (const run of runs?.length ? runs : [{ text }]) {
    const [weight, size] = [run.weight ?? style.fontWeight, (run.size ?? style.fontSize) * scale];
    ink.font = `${run.italic ? 'italic ' : ''}${String(weight)} ${String(size)}px ${fontFamilyFor(run.font ?? style.fontFamily, lang)}`;
    ink.letterSpacing = `${String((run.letterSpacing ?? 0) * scale)}px`;
    width += ink.measureText(run.text).width;
  }
  return width / scale;
}
