import type { Page } from '@playwright/test';

/** A run of words as a screen draws it, in shares of the screen (0 to 1), so screens of any size compare. */
export interface Run {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** How far its letters' tops, and their heights, differ along it: 0 when it sits straight. */
  lean: number;
  /** How much of it lies outside a box that cuts off what does not fit. */
  cut: number;
}

/** The words of the lower third up on `page`, at rest. A side or a back (drawn edge on) is left out. */
export const wordsOn = (page: Page): Promise<{ text: string; all: string; runs: Run[]; foreign: number }> =>
  page.evaluate(() => {
    const root = document.querySelector('[data-lt30]');
    if (!root) return { text: '', all: '', runs: [], foreign: 0 };
    const [w, h] = [innerWidth, innerHeight];
    const runs: Run[] = [];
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
      const letters = [...new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(text)]
        .filter((s) => s.segment.trim())
        .map((s) => {
          range.setStart(node, s.index);
          range.setEnd(node, s.index + s.segment.length);
          return range.getBoundingClientRect();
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
      let cut = 0;
      for (let el: Element | null = parent; el && el !== root; el = el.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (overflowX !== 'visible') cut = Math.max(cut, r.left - box.left, box.right - r.right);
        if (overflowY !== 'visible') cut = Math.max(cut, (r.top - box.top) / 2, (box.bottom - r.bottom) / 2);
      }
      runs.push({
        text,
        left: box.left / w,
        right: box.right / w,
        top: box.top / h,
        bottom: box.bottom / h,
        lean: lean / h,
        cut: cut / w,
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
