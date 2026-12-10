import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PipLayer } from '../../../shared/engine/state';
import { pipTakesOff } from './layer-clears';
import { LayerBar, PipOpenerButton } from './LayerBar';

/*
 * Picture in Picture and Lower Thirds in the bar along the bottom (alpha.27, the owner's review of 8 Dec, items 11
 * and 12): Pro Mode's only, beside the clears; Picture in Picture opens its window with no box up and takes the box
 * off while one is up (the show's, never the practice show's); its room holds both looks, so nothing moves.
 */

const bar = (simple = false): string =>
  renderToStaticMarkup(createElement(LayerBar, { platform: 'darwin', run: () => undefined, simple }));
const pip = (takeOff: boolean): string => renderToStaticMarkup(createElement(PipOpenerButton, { takeOff }));

/** The opening tag of the element with this test id, whatever the order of its attributes. */
const opening = (markup: string, testId: string): string => {
  const tag = new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`, 'u').exec(markup)?.[0];
  if (!tag) throw new Error(`Not drawn: ${testId}`);
  return tag;
};

/** What is inside the button with this test id, as markup (up to its closing tag). */
const inside = (markup: string, testId: string): string => {
  const start = markup.indexOf(opening(markup, testId));
  return markup.slice(start, markup.indexOf('</button>', start));
};
/** Its words as read and copied: the text inside it, tags taken out. */
const textOf = (markup: string): string => markup.replace(/<[^>]*>/gu, '');
/** Each line its words take below 1280 px (OpenerLook: a span shown as a block there), as written. */
const linesOf = (markup: string): string[] =>
  [...markup.matchAll(/<span class="max-\[1280px\]:block(?: max-\[1025px\]:hidden)?">([^<]*)<\/span>/gu)].map(
    (m) => m[1] ?? '',
  );
/** Its short name at 1024 px and narrower (alpha.28; OpenerLook's `short`), if it has one. */
const shortOf = (markup: string): string | undefined =>
  /<span class="hidden max-\[1025px\]:inline">([^<]*)<\/span>/u.exec(markup)?.[1];

describe('Picture in Picture and Lower Thirds in the bar along the bottom', () => {
  it('Pro Mode has both, after the clears and before the covers; Simple Mode has neither', () => {
    const pro = bar();
    expect(opening(pro, 'bar-pip')).toContain('aria-label="Put Picture in Picture"');
    expect(opening(pro, 'bar-lower-thirds')).toContain('aria-label="Lower Thirds"');
    const order = [
      'data-clear-room="messages"',
      'data-testid="bar-pip"',
      'data-testid="bar-lower-thirds"',
      'data-testid="wallpaper-button"',
    ];
    const at = order.map((mark) => pro.indexOf(mark));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const simple = bar(true);
    expect(simple).not.toContain('bar-pip');
    expect(simple).not.toContain('bar-lower-thirds');
  });

  it('takes the box off only while the show’s box is up, never in the practice show; else opens its window', () => {
    const box = {} as PipLayer;
    expect(pipTakesOff(box, false)).toBe(true);
    expect(pipTakesOff(box, true)).toBe(false);
    expect(pipTakesOff(null, false)).toBe(false);
    expect(pipTakesOff(undefined, false)).toBe(false);
  });

  it('opening its window it is not lit and its name says it puts one up; taking the box off it is lit, its name saying so', () => {
    const put = opening(pip(false), 'bar-pip');
    expect(put).not.toContain('data-lit');
    expect(put).toContain('aria-label="Put Picture in Picture"');
    const off = pip(true);
    expect(opening(off, 'bar-pip')).toContain('data-lit="true"');
    expect(opening(off, 'bar-pip')).toContain('aria-label="Take off Picture in Picture"');
    // Its words keep the name's start, so a voice command naming what is seen still finds it (WCAG 2.5.3).
    expect(textOf(inside(off, 'bar-pip'))).toBe('Take off');
    expect(linesOf(inside(pip(false), 'bar-pip')).join('')).toBe('Picture in Picture');
  });

  it('its room holds both looks unseen, so going up or coming off moves nothing beside it', () => {
    for (const takeOff of [false, true]) {
      const markup = pip(takeOff);
      const room = /<span[^>]*data-bar-room="pip"[^>]*>([\s\S]*?)<button/u.exec(markup)?.[1] ?? '';
      // Picture in Picture's look with its short name (alpha.28), then Take off's.
      expect(textOf(room)).toBe('Picture in PicturePictureTake off');
      expect(room.match(/aria-hidden="true" class="[^"]*invisible/gu)).toHaveLength(2);
      // Take off's held look keeps room for its dot, as the lit button does, at every width (its words beside it):
      // below 1280 px by a width's rule too, as the opener's own px-1 there would win over a plain pr.
      expect(room).toMatch(/aria-hidden="true" class="[^"]*invisible[^"]* pr-3\.5 max-\[1280px\]:pr-3"/u);
    }
    const lit = opening(pip(true), 'bar-pip');
    expect(lit).toMatch(/class="[^"]* pr-3\.5 max-\[1280px\]:pr-3[" ]/u);
    expect(lit).not.toContain('min-[1280px]:pr-3.5');
  });

  it('each shows its words at every width (alpha.27, the owner: "full name rather than just symbols"): two lines in small type and no icon below 1280 px, its icon and one line from 1280 px (1440 until alpha.27’s a-opener1280: two lines at 1280 to 1439 px beside a bar ~190 px empty)', () => {
    const markup = bar();
    for (const [id, lines] of [
      ['bar-pip', ['Picture in', ' Picture']],
      ['bar-lower-thirds', ['Lower', ' Thirds']],
    ] as const) {
      const tag = opening(markup, id);
      const own = inside(markup, id);
      // The bar's 32 px tall, no longer a 32 px square with its words for screen readers only.
      expect(tag, id).toContain('h-8');
      expect(tag, id).not.toContain('w-8');
      expect(tag, id).toContain('max-[1280px]:px-1');
      expect(own, id).not.toContain('sr-only');
      // Its words in sight at every width: small type, a line each, below 1280 px; read and copied as one line.
      expect(own, id).toMatch(/<span class="[^"]*max-\[1280px\]:text-xs[^"]*max-\[1280px\]:leading-3\.5/u);
      expect(linesOf(own), id).toEqual(lines);
      expect(textOf(own), id).toBe(`${lines.join('')}${shortOf(own) ?? ''}`);
      // Its icon from 1280 px only.
      expect(own, id).toMatch(/<svg[^>]*class="[^"]*max-\[1280px\]:hidden/u);
      // Nothing of it switches at 1440 px any more: at 1280 the bar has the room (a25-ui2-bar-spacing.spec.ts).
      expect(`${tag}${own}`, id).not.toContain('1440');
    }
    expect(linesOf(inside(pip(true), 'bar-pip'))).toEqual(['Take off']);
  });

  it('at 1024 px and narrower each shows a short name on one line, a word of its name (alpha.28, the owner on 10 Dec)', () => {
    const markup = bar();
    for (const [id, short, name] of [
      ['bar-pip', 'Picture', 'Put Picture in Picture'],
      ['bar-lower-thirds', 'Thirds', 'Lower Thirds'],
    ] as const) {
      const own = inside(markup, id);
      // The short name, shown only at 1024 px and narrower (below 1025: Tailwind's max-[…] is "narrower than").
      expect(shortOf(own), id).toBe(short);
      // The lines hidden there, shown from 1025 to 1279 px as before.
      for (const line of own.matchAll(/<span class="(max-\[1280px\]:block[^"]*)">/gu))
        expect(line[1]?.split(' '), id).toContain('max-[1025px]:hidden');
      // Its name for screen readers and voice control is the whole name, as before, and holds the word seen
      // (WCAG 2.5.3).
      expect(opening(markup, id)).toContain(`aria-label="${name}"`);
      expect(name.split(' '), id).toContain(short);
    }
    // Take off is one line already: no short name, its line shown at every width below 1280 px.
    const off = inside(pip(true), 'bar-pip');
    expect(shortOf(off)).toBeUndefined();
    expect(off).not.toContain('max-[1025px]');
    // Picture in Picture's room still holds its look with the short name and Take off's, unseen.
    const room = /<span[^>]*data-bar-room="pip"[^>]*>([\s\S]*?)<button/u.exec(pip(false))?.[1] ?? '';
    expect(shortOf(room)).toBe('Picture');
  });

  it("the bar keeps 6 px at each end (px-1.5, alpha.27: room for the openers' words from 1008 px, Help on)", () => {
    for (const simple of [false, true]) {
      const section = /<section[^>]*aria-label="Show controls"[^>]*>/u.exec(bar(simple))?.[0] ?? '';
      expect(section).toContain(' px-1.5 ');
      expect(section).not.toContain('px-3');
    }
  });
});

// The operator window's own files, as text (a renderer test reads no files: Vite hands them over).
const operatorSources = import.meta.glob<string>(['./*.tsx', './*.ts', '!./*.test.ts', '!./*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('one Take off Picture in Picture (rc1 join of rev8-layout and rev8-pip-library)', () => {
  it('only pip-store sends hidePip; the bar along the bottom takes the box off through takeOffPip and reads usePipBox', () => {
    const senders = Object.entries(operatorSources)
      .filter(([, text]) => /type:\s*'hidePip'/u.test(text))
      .map(([file]) => file);
    expect(senders).toEqual(['./pip-store.ts']);
    const layerBar = operatorSources['./LayerBar.tsx'] ?? '';
    expect(layerBar).toMatch(/takeOffPip\(\)/u);
    expect(layerBar).toMatch(/usePipBox\(\)/u);
  });
});
