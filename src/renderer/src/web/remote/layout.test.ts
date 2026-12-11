import { describe, expect, it } from 'vitest';
import { type Focused, LANDSCAPE, layoutFor, nextLayout, SHORT, typingIn, WIDE } from './layout';

/*
 * How the remote is laid out at a size (Session 18; Session 54, D5 review): a phone's tabs, a tablet upright's
 * playlist or library beside the show, a tablet held sideways' live column beside its panel; and a phone held
 * sideways, too short for either, as a phone. The media queries are answered here for a window of each size.
 */

/** The page's media queries, answered for a window `width` × `height` CSS pixels. */
const at = (width: number, height: number) => (query: string) => {
  if (query === WIDE) return width >= 768;
  if (query === LANDSCAPE) return width >= 1000 && width > height;
  if (query === SHORT) return height <= 500;
  throw new Error(`a query the test does not know: ${query}`);
};

describe('the remote’s layout at each size', () => {
  it('lays a phone out in tabs, upright or held sideways', () => {
    expect(layoutFor(at(360, 740))).toBe('phone');
    expect(layoutFor(at(375, 812))).toBe('phone');
    expect(layoutFor(at(390, 844))).toBe('phone');
    expect(layoutFor(at(430, 932))).toBe('phone');
    // Held sideways, an iPhone or a Pixel is as wide as a small tablet, but far too short for its columns; and too
    // short for Back, Next and the tabs under the middle (alpha.21): they go to its side.
    expect(layoutFor(at(740, 360))).toBe('sideways');
    expect(layoutFor(at(844, 390))).toBe('sideways');
    expect(layoutFor(at(932, 430))).toBe('sideways');
    expect(layoutFor(at(915, 412))).toBe('sideways');
  });

  it('puts a tablet upright’s playlist or library beside the show, and a tablet held sideways in columns', () => {
    expect(layoutFor(at(768, 1024))).toBe('wide');
    expect(layoutFor(at(810, 1080))).toBe('wide');
    expect(layoutFor(at(1024, 1366))).toBe('wide');
    expect(layoutFor(at(1024, 768))).toBe('landscape');
    expect(layoutFor(at(1080, 810))).toBe('landscape');
    expect(layoutFor(at(1366, 1024))).toBe('landscape');
  });
});

/*
 * The on-screen keyboard (owner, 11 Dec 2026, alpha.28: "when connected a remote device, i cant type name in chat to
 * start"): a browser that makes the page shorter under it left a phone 330 px high, laid out as one held sideways, and
 * the page was built again under the finger: the name field, its words and the keyboard gone at each try.
 */
describe('the remote’s layout while the person types', () => {
  const field = (tagName: string, more: Partial<Focused> = {}): Focused => ({ tagName, ...more });

  it('counts a field the keyboard writes in as typing, and nothing else', () => {
    expect(typingIn(field('INPUT', { type: 'text' }))).toBe(true);
    for (const type of ['search', 'email', 'tel', 'url', 'number', 'password'])
      expect(typingIn(field('INPUT', { type })), type).toBe(true);
    expect(typingIn(field('TEXTAREA'))).toBe(true);
    expect(typingIn(field('DIV', { isContentEditable: true }))).toBe(true);
    for (const type of ['button', 'checkbox', 'radio', 'range', 'file', 'submit', 'color'])
      expect(typingIn(field('INPUT', { type })), type).toBe(false);
    expect(typingIn(field('INPUT', { type: 'text', readOnly: true }))).toBe(false);
    expect(typingIn(field('TEXTAREA', { disabled: true }))).toBe(false);
    expect(typingIn(field('BUTTON'))).toBe(false);
    expect(typingIn(field('BODY'))).toBe(false);
    expect(typingIn(null)).toBe(false);
  });

  it('keeps the layout while the keyboard makes the page shorter, and follows a phone turned at once', () => {
    const upright = { layout: 'phone', width: 390 } as const;
    // The keyboard up: 390 × 330 answers "sideways"; typing, the width the same, the page stays as it is.
    expect(nextLayout(upright, { layout: 'sideways', width: 390 }, true)).toBe(upright);
    // A big tablet upright (1024 × 1366) whose keyboard leaves it wider than high: still its upright columns.
    const tablet = { layout: 'wide', width: 1024 } as const;
    expect(nextLayout(tablet, { layout: 'landscape', width: 1024 }, true)).toBe(tablet);
    // The phone turned while typing: a new width, a new layout at once.
    expect(nextLayout(upright, { layout: 'sideways', width: 844 }, true)).toEqual({
      layout: 'sideways',
      width: 844,
    });
    // Nobody typing: the window as it is, as before.
    expect(nextLayout(upright, { layout: 'sideways', width: 390 }, false)).toEqual({
      layout: 'sideways',
      width: 390,
    });
    // Nothing changed: the same, so nothing on the page is drawn again.
    expect(nextLayout(upright, { layout: 'phone', width: 390 }, false)).toBe(upright);
  });
});
