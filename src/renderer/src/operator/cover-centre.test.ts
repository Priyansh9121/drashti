import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LayerBar, OFF_KEY } from './LayerBar';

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
        expect(
          button.indexOf(`<span data-console-label30="" data-console-motion-paint30="">${word}</span>`),
        ).toBeGreaterThan(-1);
        expect(
          button.indexOf(`<span data-console-label30="" data-console-motion-paint30="">${word}</span>`),
        ).toBeLessThan(button.indexOf('<kbd'));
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
      expect(
        button.indexOf('<span data-console-label30="" data-console-motion-paint30="">Clear all</span>'),
      ).toBeLessThan(button.indexOf('<kbd'));
      // The room's copy of Clear all as it can be pressed (bolder, first): the key once, after its words.
      const copy = room.slice(0, room.indexOf('<button'));
      const copyKeys = [...copy.matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/gu)];
      expect(copyKeys.map((k) => k[1])).toEqual([keys[0]?.[1]]);
      expect(copyKeys[0]?.index).toBeGreaterThan(
        copy.indexOf('<span data-console-label30="" data-console-motion-paint30="">Clear all</span>'),
      );
    });
});

/*
 * Picture in Picture lit (Take off) had its own even padding here (alpha.27, ui-live11's pass 2). It left the bar in
 * alpha.28 (P7: it lives in the top bar alone, opening its own window, P8), so no room of the bar is held for it and
 * none changes as the box goes up or comes off: the bar's buttons are the same with the box up as without
 * (a28-ui-pip-window.spec.ts measures that in the window).
 */
describe('Picture in Picture holds no room in the bar (alpha.28 P7)', () => {
  it('draws no Picture in Picture button, room or padding of its own in either mode', () => {
    for (const simple of [false, true]) {
      const markup = bar(simple);
      expect(markup).not.toContain('data-bar-room="pip"');
      expect(markup).not.toContain('bar-pip');
      // Its lit look's even padding (pl-3.5 at the start, the dot's room at the end) is nowhere in the bar.
      expect(markup).not.toContain('pl-3.5');
      expect(markup).not.toContain('max-[1280px]:pl-1');
    }
  });
});
