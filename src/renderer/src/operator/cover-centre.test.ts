import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LayerBar, OFF_KEY, PipOpenerButton } from './LayerBar';

/*
 * The Wallpaper's and Black-out's icon and word in the middle while they are off (alpha.27, the owner's "i still see a
 * lot of UI mis-center in the app", 9 Dec; ui-live11's audit of rc6: their see-through key kept its room after the word,
 * which sat 12 to 17 px left of the middle). Off, the key stands out of the flow at the end of the room, inside the bar
 * button's padding, where the on look's key ends; the room is still the on look's (its unseen copy), so no box changes.
 * On, the words and key are in the flow as before. The e2e half (a27-bar-centre.spec.ts) measures the words' middle.
 */

const bar = (simple: boolean): string =>
  renderToStaticMarkup(createElement(LayerBar, { platform: 'darwin', run: () => undefined, simple }));

/** The whole button with this test id, from its opening tag to its end. */
const buttonOf = (markup: string, testId: string): string => {
  const found = new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>.*?</button>`, 'su').exec(markup)?.[0];
  if (!found) throw new Error(`No button ${testId}`);
  return found;
};

const classOf = (tag: string): string[] => (/\sclass="([^"]*)"/u.exec(tag)?.[1] ?? '').split(/\s+/u);

describe("the covers' off look: icon and word centred, the key at the room's end", () => {
  for (const simple of [false, true])
    for (const [id, word] of [
      [simple ? 'simple-wallpaper' : 'wallpaper-button', 'Wallpaper'],
      [simple ? 'simple-blackout' : 'blackout-button', 'Black-out'],
    ] as const)
      it(`${simple ? 'Simple' : 'Pro'} Mode: ${word}`, () => {
        const button = buttonOf(bar(simple), id);
        expect(button).toContain('data-dimmed="true"');
        const own = classOf(button.slice(0, button.indexOf('>') + 1));
        // The bar button's padding, which the key's place answers to.
        expect(own).toEqual(expect.arrayContaining(['relative', 'px-2', 'min-[1280px]:px-2.5']));
        const key = /<kbd[^>]*>/u.exec(button)?.[0];
        if (key === undefined) {
          // Black-out's key is off until B, . and ? are on (the bar's own rule): nothing to place.
          expect(word).toBe('Black-out');
          return;
        }
        const placed = classOf(key);
        expect(placed).toEqual(expect.arrayContaining(OFF_KEY.split(' ')));
        // At the padding's edge: right-2 below 1280 px, right-2.5 from it, as px-2 and px-2.5.
        expect(placed).toEqual(expect.arrayContaining(['absolute', 'right-2', 'min-[1280px]:right-2.5']));
        // No transform (nothing promoted, help.css), and no margin to unbalance it.
        expect(placed.some((n) => /translate|^m[lrx]?-/u.test(n))).toBe(false);
        // The word in the flow, the key after it.
        expect(button.indexOf(`<span>${word}</span>`)).toBeGreaterThan(-1);
        expect(button.indexOf(`<span>${word}</span>`)).toBeLessThan(button.indexOf('<kbd'));
      });
});

/*
 * Clear all (alpha.27, ui-live11's audit: its words 13 to 14 px left of the middle; pass 2: its room held the key on
 * both sides of the words, 10 px the bar's ? needs at 1008 px with Help on): its icon, words and key in the flow, as
 * the room's copy has them, once; help.css takes the hidden key out of the flow at rest (lit-clear-keys.test.ts), so
 * the words stand in the middle then and make room for the key with Help on.
 */
describe('Clear all: its key in the flow after its words, its room the look with the key once', () => {
  for (const simple of [false, true])
    it(`${simple ? 'Simple' : 'Pro'} Mode`, () => {
      const markup = bar(simple);
      const start = markup.indexOf('data-bar-room="clear-all"');
      expect(start).toBeGreaterThan(-1);
      const room = markup.slice(start, markup.indexOf('role="group"', start));
      const button = /<button[^>]*>.*?<\/button>/su.exec(room)?.[0] ?? '';
      expect(button).toContain('Clear all');
      expect(classOf(button.slice(0, button.indexOf('>') + 1))).toEqual(
        expect.arrayContaining(['px-2', 'min-[1280px]:px-2.5']),
      );
      const keys = [...button.matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/gu)];
      expect(keys).toHaveLength(1);
      const placed = classOf(keys[0]?.[0] ?? '');
      // In the flow: none of a cover's off key's placing, nothing moved by a transform or a margin.
      for (const name of OFF_KEY.split(' ')) expect(placed).not.toContain(name);
      expect(placed.some((n) => /translate|^m[lrx]?-/u.test(n))).toBe(false);
      expect(button.indexOf('<span>Clear all</span>')).toBeLessThan(button.indexOf('<kbd'));
      // The room's copy of Clear all as it can be pressed (bolder, first): the key once, after its words.
      const copy = room.slice(0, room.indexOf('<button'));
      const copyKeys = [...copy.matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/gu)];
      expect(copyKeys.map((k) => k[1])).toEqual([keys[0]?.[1]]);
      expect(copyKeys[0]?.index).toBeGreaterThan(copy.indexOf('<span>Clear all</span>'));
    });
});

/*
 * Picture in Picture lit (Take off), its icon and words in the middle from 1280 px (1440 until a-opener1280; ui-live11's pass 2: 2 px left of the
 * middle at 1920): the shown button's start padding is its dot's end padding there; below 1280 px it keeps 4 (the dot
 * would meet centred words). The room's unseen copies keep theirs, so no box changes (a27-bar-centre.spec.ts).
 */
describe('Picture in Picture lit: even padding from 1280 px, on the shown button alone', () => {
  it('pads the lit button 14 px at both ends from 1280 px, 4 and 12 below', () => {
    const markup = renderToStaticMarkup(createElement(PipOpenerButton, { takeOff: true }));
    const button = /<button[^>]*data-testid="bar-pip"[^>]*>/u.exec(markup)?.[0] ?? '';
    expect(classOf(button)).toEqual(
      expect.arrayContaining(['pl-3.5', 'pr-3.5', 'max-[1280px]:pl-1', 'max-[1280px]:pr-3']),
    );
    expect(button).not.toContain('1440');
    // The room's two unseen looks keep their own padding: the room, and so the bar, the same.
    const room = /<span[^>]*data-bar-room="pip"[^>]*>([\s\S]*?)<button/u.exec(markup)?.[1] ?? '';
    expect(room).not.toContain('pl-3.5');
    expect(room.match(/aria-hidden="true" class="[^"]*invisible/gu)).toHaveLength(2);
  });
  it('leaves the unlit button as it was', () => {
    const markup = renderToStaticMarkup(createElement(PipOpenerButton, { takeOff: false }));
    const button = /<button[^>]*data-testid="bar-pip"[^>]*>/u.exec(markup)?.[0] ?? '';
    expect(classOf(button)).not.toContain('pl-3.5');
  });
});
