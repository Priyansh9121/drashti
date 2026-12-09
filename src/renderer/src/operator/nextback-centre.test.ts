import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from '../ui/Button';
import { NextBack } from './NextBack';

/*
 * Back's and Next's words centred (alpha.27, the owner's review of 8 Dec, item 2: "Back/Next UI is not properly
 * centered"). Each button keeps its key's room after its words while the key is see-through (Help off, Alt not held),
 * so a button that centred its words, chevron and key together drew the words a key's room left of its middle. Where
 * the key has room, the button's start padding is its end padding plus the key and the gap before it, so the words
 * and chevron sit in the middle; showing the key moves nothing. Below that row the key is gone and the padding even.
 */

const markup = (oops = true): string =>
  renderToStaticMarkup(createElement(NextBack, { platform: 'darwin', run: () => undefined, oops }));

/** The class names of the element whose opening tag this is. */
const classOf = (tag: string): string => {
  const names = /\sclass="([^"]*)"/u.exec(tag)?.[1];
  if (names === undefined) throw new Error(`No class names: ${tag}`);
  return names;
};

/** The button with this test id: its own class names and its key's. */
const button = (html: string, testId: string): { own: string; key: string } => {
  const at = html.indexOf(`data-testid="${testId}"`);
  if (at < 0) throw new Error(`Not drawn: ${testId}`);
  const start = html.lastIndexOf('<button', at);
  const end = html.indexOf('</button>', at);
  const own = /^<button[^>]*>/u.exec(html.slice(start, end))?.[0];
  const key = /<kbd[^>]*>/u.exec(html.slice(start, end))?.[0];
  if (own === undefined || key === undefined) throw new Error(`No button or key: ${testId}`);
  return { own: classOf(own), key: classOf(key) };
};

const has = (classes: string, name: string): boolean => classes.split(/\s+/u).includes(name);

/** A spacing utility's size in px (Tailwind's 4 px step), under this prefix; null when there is none. */
const size = (classes: string, prefix: string, utility: string): number | null => {
  for (const name of classes.split(/\s+/u)) {
    if (!name.startsWith(`${prefix}${utility}-`)) continue;
    const step = Number(name.slice(prefix.length + utility.length + 1));
    if (Number.isFinite(step)) return step * 4;
  }
  return null;
};

/** Where the key has room (NextBack's row from 20.5rem). */
const ROOM = '@min-[20.5rem]/nextback:';

describe("Back's and Next's words in the middle of their buttons", () => {
  it("gives the key's room back at the start where the key has room, so its words and chevron are centred", () => {
    for (const html of [markup(), markup(false)])
      for (const id of ['show-back', 'show-next']) {
        const { own, key } = button(html, id);
        const start = size(own, ROOM, 'pl');
        const end = size(own, ROOM, 'pr');
        const gap = size(own, ROOM, 'gap');
        // The key's own width, whatever its letter's: a fixed room, so the balance holds on every system's font.
        const keyWidth = size(key, '', 'w');
        expect(
          [start, end, gap, keyWidth].every((n) => n !== null),
          `${id}: ${own} / ${key}`,
        ).toBe(true);
        // No margin before the key besides the gap: the start padding answers exactly for what follows the words.
        expect(
          key.split(/\s+/u).some((n) => /(^|:)m[lrx]?-/u.test(n)),
          key,
        ).toBe(false);
        expect(start).toBe((end ?? 0) + (gap ?? 0) + (keyWidth ?? 0));
        // Below that row the key is gone and the padding (the button's own px-4, px-3.5 narrower) even again.
        expect(has(key, '@max-[20.5rem]/nextback:hidden'), key).toBe(true);
        expect(
          own.split(/\s+/u).some((n) => /^p[lr]-/u.test(n)),
          own,
        ).toBe(false);
        expect(has(own, 'px-4') && has(own, '@max-[19rem]/nextback:px-3.5'), own).toBe(true);
      }
  });

  it('needs no more room than before: padding and gaps with the key at most the old 16 + 16 px and two 8 px gaps', () => {
    for (const id of ['show-back', 'show-next']) {
      const { own } = button(markup(), id);
      const used =
        (size(own, ROOM, 'pl') ?? Infinity) +
        (size(own, ROOM, 'pr') ?? Infinity) +
        2 * (size(own, ROOM, 'gap') ?? Infinity);
      expect(used).toBeLessThanOrEqual(16 + 16 + 2 * 8);
    }
  });

  it("a button's key keeps its 4 px margin unless the caller places the key itself", () => {
    const plain = renderToStaticMarkup(createElement(Button, { kbd: 'F9' }, 'Oops'));
    expect(has(classOf(/<kbd[^>]*>/u.exec(plain)?.[0] ?? ''), 'ml-1')).toBe(true);
    const placed = renderToStaticMarkup(createElement(Button, { kbd: '→', kbdClassName: 'w-5' }, 'Next'));
    const key = classOf(/<kbd[^>]*>/u.exec(placed)?.[0] ?? '');
    expect(has(key, 'ml-1')).toBe(false);
    expect(has(key, 'w-5')).toBe(true);
  });
});

/*
 * Oops's words centred too (alpha.27, the owner's "i still see a lot of UI mis-center in the app", 9 Dec; ui-live11's
 * audit: its see-through F9 kept its room after the words, "Oops" 15 px left of its middle). As Back's and Next's: the
 * key in a fixed room, no margin before it but the button's gap, and the same room again before the icon.
 */
describe("Oops's words in the middle of its button", () => {
  it("gives the key's room back at the start, so its icon and word are centred", () => {
    const { own, key } = button(markup(), 'show-oops');
    const start = size(own, '', 'pl');
    const end = size(own, '', 'pr');
    const gap = size(own, '', 'gap');
    const keyWidth = size(key, '', 'w');
    expect(
      [start, end, gap, keyWidth].every((n) => n !== null),
      `${own} / ${key}`,
    ).toBe(true);
    expect(
      key.split(/\s+/u).some((n) => /(^|:)m[lrx]?-/u.test(n)),
      key,
    ).toBe(false);
    expect(start).toBe((end ?? 0) + (gap ?? 0) + (keyWidth ?? 0));
  });
});

/*
 * The row in line with LIVE's picture (alpha.27, the owner's review of 8 Dec, item 2: "align both buttons/next-preview/
 * Oops with the LIVE preview"). The row was Back, Next, then the next picture (1fr, 1fr, auto): the pair's middle sat
 * the picture's 56 px and a gap, halved, left of LIVE's middle (32 px). Now Back, the next picture, Next in even tracks
 * (1fr, auto, 1fr), so Back starts at the picture's left edge, Next ends at its right, the next picture is the middle,
 * and the buttons keep the widths they had. Oops starts its line under Back. LIVE's picture and both lines have the
 * same side padding (px-3), so their edges meet (the e2e specs measure them: look-depth, video-cue-still).
 */
describe("Back, the next picture and Next in line with LIVE's picture", () => {
  /** The opening tag of the element whose test id this is, and where it is in the markup. */
  const at = (html: string, testId: string): number => {
    const i = html.indexOf(`data-testid="${testId}"`);
    if (i < 0) throw new Error(`Not drawn: ${testId}`);
    return i;
  };
  const rowOf = (html: string): string => {
    const start = html.lastIndexOf('<div', at(html, 'show-back'));
    return /^<div[^>]*>/u.exec(html.slice(start))?.[0] ?? '';
  };

  it('is Back, the next picture, Next, in even tracks either side of the picture (Pro, Simple and practice alike)', () => {
    for (const html of [markup(), markup(false)]) {
      const row = classOf(rowOf(html));
      expect(has(row, 'grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]'), row).toBe(true);
      expect(has(row, 'px-3'), row).toBe(true);
      expect(at(html, 'show-back')).toBeLessThan(at(html, 'next-up'));
      expect(at(html, 'next-up')).toBeLessThan(at(html, 'show-next'));
      // All three in the one row: the next picture is the row's own child, between the buttons.
      const rowStart = html.indexOf(rowOf(html));
      const rowEnd = html.includes('show-oops') ? at(html, 'show-oops') : html.length;
      for (const id of ['show-back', 'next-up', 'show-next'])
        expect(at(html, id) > rowStart && at(html, id) < rowEnd, id).toBe(true);
    }
  });

  it("keeps the next picture's size and its words for screen readers", () => {
    const html = markup();
    const tag = /<span[^>]*data-testid="next-up"[^>]*>/u.exec(html)?.[0] ?? '';
    const own = classOf(tag);
    expect(has(own, 'w-14') && has(own, 'aspect-video') && has(own, 'shrink-0'), own).toBe(true);
    expect(tag).toMatch(/role="img"/u);
    expect(tag).toMatch(/aria-label="Next up: [^"]+"/u);
  });

  it("Oops's line starts at the same edge (px-3), Oops its first", () => {
    const html = markup();
    const start = html.lastIndexOf('<div', at(html, 'show-oops'));
    const line = classOf(/^<div[^>]*>/u.exec(html.slice(start))?.[0] ?? '');
    expect(has(line, 'px-3'), line).toBe(true);
    expect(html.indexOf('<button', start)).toBe(html.lastIndexOf('<button', at(html, 'show-oops')));
  });
});
