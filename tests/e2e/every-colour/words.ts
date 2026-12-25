import type { Page } from '@playwright/test';
import { decodePng } from '../helpers/seeing/png-decode';

/** Where a letter's ink should be, in the page's own pixels. */
interface Ink {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A run of words as a screen draws it, in shares of the screen (0 to 1), so screens of any size compare. */
export interface Run {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** How far its letters' tops, and their heights, differ along it: 0 when it sits straight. */
  lean: number;
  letters: Ink[];
}

/** The words of the lower third up on `page`, at rest. A side or a back (drawn edge on) is left out. */
export const wordsOn = (page: Page): Promise<{ text: string; all: string; runs: Run[]; foreign: number }> =>
  page.evaluate(() => {
    const root = document.querySelector('[data-lt30]');
    if (!root) return { text: '', all: '', runs: [], foreign: 0 };
    const [w, h] = [innerWidth, innerHeight];
    const runs: Run[] = [];
    const pen = new OffscreenCanvas(1, 1).getContext('2d');
    if (!pen) throw new Error('no canvas');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      const parent = node.parentElement;
      if (!text.trim() || !parent) continue;
      // The words kept for a screen reader are never seen.
      if (parent.closest('[data-lt-reading-plane]')) continue;
      if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      const style = getComputedStyle(parent);
      pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const inks: Ink[] = [];
      const letters = [...new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(text)]
        .filter((s) => s.segment.trim())
        .map((s) => {
          range.setStart(node, s.index);
          range.setEnd(node, s.index + s.segment.length);
          const r = range.getBoundingClientRect();
          // Where its ink is, inside the room the letter takes.
          const drawn = style.textTransform === 'uppercase' ? s.segment.toUpperCase() : s.segment;
          const m = pen.measureText(drawn);
          const scale = r.height / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
          const line = r.top + m.fontBoundingBoxAscent * scale;
          inks.push({
            text: s.segment,
            left: r.left - m.actualBoundingBoxLeft * scale,
            right: r.left + m.actualBoundingBoxRight * scale,
            top: line - m.actualBoundingBoxAscent * scale,
            bottom: line + m.actualBoundingBoxDescent * scale,
          });
          return r;
        })
        .filter((r) => r.width > 0.2);
      const spread = (values: number[]) => (values.length ? Math.max(...values) - Math.min(...values) : 0);
      // Words on two lines are straight too: each line's letters are compared with that line's alone.
      const lines = new Map<number, DOMRect[]>();
      for (const r of letters) {
        const at = [...lines.keys()].find((top) => Math.abs(top - r.top) < r.height / 2) ?? r.top;
        lines.set(at, [...(lines.get(at) ?? []), r]);
      }
      const lean = Math.max(
        0,
        ...[...lines.values()].map((line) =>
          Math.max(spread(line.map((r) => r.top)), spread(line.map((r) => r.height))),
        ),
      );
      runs.push({
        text,
        left: box.left / w,
        right: box.right / w,
        top: box.top / h,
        bottom: box.bottom / h,
        lean: lean / h,
        letters: inks,
      });
    }
    const foreign = root.querySelectorAll('img, script, iframe, a, b, [onclick], [onerror]').length;
    // As read: row by row, left to right. A letter drawn twice in one place (a flap's two halves or sides) is one letter.
    const read = runs
      .filter(
        (r, i) =>
          !runs
            .slice(0, i)
            .some(
              (o) =>
                o.text === r.text &&
                Math.min(o.right, r.right) - Math.max(o.left, r.left) > (r.right - r.left) / 2 &&
                Math.abs(o.top - r.top) < 0.03,
            ),
      )
      .sort((a, b) => (Math.abs(a.top - b.top) < 0.015 ? a.left - b.left : a.top - b.top));
    return { text: read.map((r) => r.text).join(' '), all: root.textContent, runs, foreign };
  });

/** Words compared as read: no spaces, no case (some designs draw capitals). */
export const asRead = (text: string): string =>
  text.normalize('NFC').replace(/\s+/gu, '').toLocaleUpperCase('en');

/** A letter's ink must stand out from what is behind it by this much (0 to 255) to count as seen. */
const STANDS_OUT = 60;
/** How much of a letter's width and height must be seen. */
const ENOUGH = 0.6;

/**
 * The letters nobody can see in `shown`, the page's picture: covered, cut off, or nearly the colour behind them. The
 * same picture is taken without its words, and what differs is what the eye sees of them.
 */
export async function unseenOn(page: Page, shown: Buffer, runs: readonly Run[]): Promise<Set<Ink>> {
  const style = await page.addStyleTag({
    content: '[data-lt30] * { color: transparent !important; text-shadow: none !important; }',
  });
  const without = decodePng(await page.screenshot());
  await style.evaluate((el) => {
    (el as Element).remove();
  });
  const withWords = decodePng(shown);
  const scale = withWords.width / (await page.evaluate(() => innerWidth));
  const unseen = new Set<Ink>();
  for (const letter of runs.flatMap((r) => r.letters)) {
    const [x0, x1] = [Math.round(letter.left * scale), Math.round(letter.right * scale)];
    const [y0, y1] = [Math.round(letter.top * scale), Math.round(letter.bottom * scale)];
    if (x1 - x0 < 2 || y1 - y0 < 2) continue;
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let y = Math.max(0, y0); y < Math.min(withWords.height, y1); y++)
      for (let x = Math.max(0, x0); x < Math.min(withWords.width, x1); x++) {
        const at = (y * withWords.width + x) * 4;
        const apart = Math.max(
          ...[0, 1, 2].map((c) => Math.abs((withWords.rgba[at + c] ?? 0) - (without.rgba[at + c] ?? 0))),
        );
        if (apart < STANDS_OUT) continue;
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
    if (right - left < ENOUGH * (x1 - x0) || bottom - top < ENOUGH * (y1 - y0)) unseen.add(letter);
  }
  return unseen;
}

/** The unseen letters of `line`: of its clearest copy, or of its letters one by one where each has a tile of its own. */
export function unseenOf(line: string, runs: readonly Run[], unseen: ReadonlySet<Ink>): string {
  const missing = (letters: readonly Ink[]) => letters.filter((l) => unseen.has(l)).map((l) => l.text);
  const copies = runs.filter((r) => asRead(r.text) === asRead(line));
  const tiles = runs.filter((r) => r.letters.length === 1);
  const read = copies.length
    ? copies.map((r) => missing(r.letters))
    : [missing(tiles.flatMap((r) => r.letters))];
  return (read.sort((a, b) => a.length - b.length)[0] ?? []).join(' ');
}
