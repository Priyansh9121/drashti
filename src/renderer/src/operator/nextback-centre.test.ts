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
