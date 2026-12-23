import type { SlideElement, TextElement, TextRun } from './model';
import { pdfWordBaseline, pdfWordFont } from './pdf-word-font';
import { mergeRuns } from './text-runs';

const baselineOf = ({ frame, style }: TextElement) =>
  frame.y + pdfWordBaseline(style.fontFamily) * style.fontSize;

/** Whether some words go on in the same line: on its baseline, as large, and no wider a gap than between words. */
function goesOn(line: TextElement, next: TextElement): boolean {
  const size = line.style.fontSize;
  const gap = next.frame.x - line.frame.x - line.frame.width;
  return (
    line.opacity === next.opacity &&
    Math.abs(next.style.fontSize - size) < size * 0.02 &&
    Math.abs(baselineOf(next) - baselineOf(line)) < size * 0.05 &&
    gap > -size * 0.2 &&
    gap < size * 0.7
  );
}

/** The words of a piece with what is its own of their look, the line's left out. */
const runsOf = (piece: TextElement, line: TextElement): TextRun[] =>
  (piece.runs ?? [{ text: piece.text }]).map((run) => ({
    ...run,
    ...(piece.style.color !== line.style.color ? { color: piece.style.color } : {}),
    ...(piece.style.fontWeight !== line.style.fontWeight ? { weight: piece.style.fontWeight } : {}),
  }));

/** A PDF paints a line in pieces, a word or half a word at a time: each line one box, in the order it is painted. */
export function pdfLines(elements: readonly SlideElement[]): SlideElement[] {
  const result: SlideElement[] = [];
  for (const next of elements) {
    const line = result.at(-1);
    if (line?.kind !== 'text' || next.kind !== 'text' || !goesOn(line, next)) {
      result.push(next);
      continue;
    }
    const size = line.style.fontSize;
    const apart = next.frame.x - line.frame.x - line.frame.width > size * 0.15;
    const between = apart && !/\s$/u.test(line.text) && !/^\s/u.test(next.text) ? ' ' : '';
    const before = runsOf(line, line);
    const runs = mergeRuns(
      [...before, { ...before.at(-1), text: between }, ...runsOf(next, line)].filter((run) => run.text),
    );
    const text = line.text + between + next.text;
    const { family, lang } = pdfWordFont(text);
    const { runs: _runs, ...box } = line;
    result[result.length - 1] = {
      ...box,
      text,
      lang,
      frame: {
        ...line.frame,
        y: baselineOf(line) - pdfWordBaseline(family) * size,
        width: next.frame.x + next.frame.width - line.frame.x,
      },
      style: { ...line.style, fontFamily: family },
      ...(runs.length > 1 || Object.keys(runs[0] ?? {}).length > 1 ? { runs } : {}),
    };
  }
  return result;
}
