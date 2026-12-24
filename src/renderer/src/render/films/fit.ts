import { fontFamilyFor } from '../fonts';
import { detectLang } from '../../../../shared/text-runs';
import type { LowerThirdFont } from '../../../../shared/lower-third-fonts';
import type { Film, FilmRow, FilmWords } from './film';

/** How far a line shrinks before it is written on two rows instead. */
const SHRINKS = 0.68;
const LEADING = 1.36;

let pen: CanvasRenderingContext2D | null | undefined;
/** How wide words are at one unit's size, and how far their line's middle is from the letters' foot. */
function measured(text: string, family: string, weight: number, spacing: number) {
  pen ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!pen) return { width: text.length * (0.56 + spacing), foot: 0.36 };
  pen.font = `${String(weight)} 100px ${family}`;
  pen.letterSpacing = `${String(spacing * 100)}px`;
  const m = pen.measureText(text);
  return { width: m.width / 100, foot: (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 200 };
}

/** Words on two rows, as even as their spaces allow; a word too long for that is parted between two letters. */
function halved(text: string, wide: (part: string) => number): [string, string] {
  const spaces = [...text.matchAll(/\s+/gu)].map((m) => [
    text.slice(0, m.index),
    text.slice(m.index + m[0].length),
  ]);
  const letters = [...new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(text)].map(
    (s) => s.index,
  );
  const middle = letters[Math.ceil(letters.length / 2)] ?? text.length;
  const longest = ([a = '', b = '']: readonly string[]) => Math.max(wide(a), wide(b));
  const best = spaces.sort((a, b) => longest(a) - longest(b))[0];
  const parted = [text.slice(0, middle), text.slice(middle)];
  const [a = '', b = ''] = best && longest(best) < longest(parted) * 1.5 ? best : parted;
  return [a, b];
}

/**
 * The lines laid out on a plate no wider than `most`: long ones smaller, then on two rows. `before` is the room kept
 * at the start (a design's own piece, or a logo); `typed` the look's own font and weight, where it has them.
 */
export function layOut(
  film: Film,
  lines: readonly string[],
  most: number,
  before: number,
  align: 'left' | 'centre' | 'right',
  typed?: { font: LowerThirdFont; weight: number },
): FilmWords {
  const [top, right, bottom, left] = film.pad;
  const room = most - left - right - before;
  const rows: FilmRow[] = [];
  let y = top;
  lines.forEach((text, line) => {
    const [size, weight, spacing] = film.type[line] ?? film.type[film.type.length - 1] ?? [30, 400, 0];
    if (!text.trim()) return;
    const family = fontFamilyFor(typed?.font ?? film.font, detectLang(text));
    const heavy = typed?.weight ?? weight;
    // Letters of a joined script are never spaced apart.
    const apart = /^[\p{Script=Latin}\p{Script=Common}]*$/u.test(text) ? spacing : 0;
    const wide = (words: string) => measured(words, family, heavy, apart).width;
    const { foot } = measured(text, family, heavy, apart);
    const one = room / (wide(text) * size);
    const parts = one < SHRINKS ? halved(text, wide) : [text];
    const fitted = size * Math.min(1, one < SHRINKS ? 0.86 : 1, room / (Math.max(...parts.map(wide)) * size));
    for (const words of parts) {
      const tall = fitted * LEADING;
      rows.push({
        text: words,
        line,
        family,
        weight: heavy,
        size: fitted,
        spacing: apart,
        x: 0,
        baseline: y + tall / 2 + foot * fitted,
        width: wide(words) * fitted,
      });
      y += tall;
    }
  });
  const widest = Math.max(220, ...rows.map((row) => row.width));
  const w = Math.ceil(left + before + widest + right);
  for (const row of rows)
    row.x =
      left + before + (before || align === 'left' ? 0 : (widest - row.width) / (align === 'centre' ? 2 : 1));
  return { rows, w, h: Math.ceil(y + bottom) };
}
