/**
 * measureLtBox29 on a fake layout (the unit project has no DOM): each UTF-16 code unit is ADVANCE px wide, so a
 * measured rect says exactly which characters it spans.
 * - A space is no letter: grapheme n is the view's letter unit n (cutIntoUnits), with no cell or dash in a word gap.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cutIntoUnits, LOWER_THIRD_ANIMATIONS } from '../../../shared/lower-third-animations';
import { measureLtBox29 } from './lt-motion-overlay-29';

const ADVANCE = 4;
interface FakeLine {
  readonly text: string;
  readonly lang: string;
  readonly x: number;
  readonly y: number;
  readonly height: number;
}

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as unknown as DOMRectReadOnly;

/** A band of [data-lt-line] elements, one text node each, laid out at ADVANCE px per code unit. */
function fakeBand(lines: readonly FakeLine[], width = 1100, height = 208): HTMLElement {
  const elements = lines.map((line) => {
    const node = { data: line.text };
    let start = 0;
    let end = 0;
    const document = {
      createTreeWalker: () => {
        let walked = false;
        return {
          nextNode: () => {
            if (walked) return null;
            walked = true;
            return node;
          },
        };
      },
      createRange: () => ({
        setStart: (_node: unknown, offset: number) => {
          start = offset;
        },
        setEnd: (_node: unknown, offset: number) => {
          end = offset;
        },
        getBoundingClientRect: () =>
          rect(line.x + start * ADVANCE, line.y, (end - start) * ADVANCE, line.height),
      }),
    };
    return {
      lang: line.lang,
      ownerDocument: document,
      getBoundingClientRect: () => rect(line.x, line.y, line.text.length * ADVANCE, line.height),
    };
  });
  return {
    querySelectorAll: (selector: string) => (selector === '[data-lt-line]' ? elements : []),
    getBoundingClientRect: () => rect(0, 0, width, height),
    offsetWidth: width,
    offsetHeight: height,
    clientWidth: width,
    clientHeight: height,
    clientLeft: 0,
    clientTop: 0,
  } as unknown as HTMLElement;
}

const LINES: readonly FakeLine[] = [
  { text: 'શ્રી ક્ષેત્રપાલ', lang: 'gu', x: 48, y: 24, height: 92 },
  { text: ' Evening  Assembly ', lang: 'en', x: 48, y: 128, height: 56 },
];

/** The view's letter units of one line, in order (cutIntoUnits, a letter animation). */
function letterUnits(text: string): string[] {
  const letter = LOWER_THIRD_ANIMATIONS.find((a) => a.unit === 'letter');
  if (!letter) throw new Error('no letter animation');
  return (cutIntoUnits([text], letter).pieces[0] ?? []).flatMap((p) => (p.unit === null ? [] : [p.text]));
}

describe('measureLtBox29: graphemes are letters', () => {
  beforeEach(() => {
    vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('measures no space as a grapheme: grapheme n is letter unit n', () => {
    const box = measureLtBox29(fakeBand(LINES), 1);
    expect(box.lines.map((line) => line.graphemes.length)).toEqual([5, 15]);
    // શ્રી|␠|ક્ષે|ત્ર|પા|લ: the space at code unit 4 has no rect; the clusters keep their own offsets.
    expect(box.lines[0]?.graphemes).toEqual([
      { x: 48, y: 24, width: 16, height: 92 },
      { x: 68, y: 24, width: 16, height: 92 },
      { x: 84, y: 24, width: 12, height: 92 },
      { x: 96, y: 24, width: 8, height: 92 },
      { x: 104, y: 24, width: 4, height: 92 },
    ]);
    LINES.forEach((line, l) => {
      const units = letterUnits(line.text);
      const graphemes = box.lines[l]?.graphemes ?? [];
      expect(graphemes.map((g) => g.width / ADVANCE)).toEqual(units.map((u) => u.length));
      // and each sits where its unit sits in the text
      let from = 0;
      units.forEach((unit, n) => {
        const at = line.text.indexOf(unit, from);
        from = at + unit.length;
        expect(graphemes[n]?.x, `${line.text}: unit ${String(n)} '${unit}'`).toBe(line.x + at * ADVANCE);
      });
    });
  });

  it('still measures whole words and the line box', () => {
    const box = measureLtBox29(fakeBand(LINES), 1);
    expect(box.lines[0]?.words).toEqual([
      { x: 48, y: 24, width: 16, height: 92 },
      { x: 68, y: 24, width: 40, height: 92 },
    ]);
    expect(box.lines[1]?.words.map((w) => w.width / ADVANCE)).toEqual([7, 8]);
    expect(box.lines[0]?.rect).toEqual({ x: 48, y: 24, width: 15 * ADVANCE, height: 92 });
    expect([box.width, box.height, box.px]).toEqual([1100, 208, 1]);
  });
});
