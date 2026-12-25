import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
  metalWords31,
} from '../../../../src/shared/appearance/colours/approved-look';
import { contrastRatio, over } from '../../../../src/shared/words/contrast';
import { COLOUR_COUNT } from '../../../../src/shared/appearance/colours/colour-count.fixture';

/*
 * Today's greeting, the largest words in the window, drawn in the colour's own metal (alpha.31, the owner's nineteen
 * styles: big type). Worked out for every approved colour, at every place in the gradient and not only at its stops.
 */
const css = readFileSync(
  join(__dirname, '../../../../src/renderer/src/operator/today/layout-today.css'),
  'utf8',
);
const stops = (metal: string) => metal.match(/#[0-9a-f]{6}/gu) ?? [];
/** Every paint of the gradient: its stops, and twenty between each two, as the browser mixes them. */
const paints = (metal: string) =>
  stops(metal).flatMap((from, i, all) => {
    const to = all[i + 1];
    return to === undefined ? [from] : Array.from({ length: 20 }, (_, step) => over(to, step / 20, from));
  });

describe('Today’s greeting in the colour’s own metal', () => {
  it('reads 7:1 at its weakest place in every colour, where the colour’s own light is strongest too', () => {
    expect(APPROVED_COLOURS_30).toHaveLength(COLOUR_COUNT);
    for (const { id, t } of APPROVED_COLOURS_30) {
      const metal = metalWords31(t);
      expect(approvedConsoleVars30(t)['--console-big'], id).toBe(metal);
      for (const ground of [t.bg, t.wbg])
        for (const paint of paints(metal))
          expect(contrastRatio(paint, ground), `${id}: ${paint} on ${ground}`).toBeGreaterThanOrEqual(7);
    }
    expect(approvedConsoleVars30()['--console-big']).toBe('initial');
  });

  it('is metal, with a light in it that is seen, but where the metal is rose, or there is none', () => {
    const plain: string[] = [];
    for (const { id, t } of APPROVED_COLOURS_30) {
      const metal = metalWords31(t);
      if (metal === `${t.tx},${t.tx}`) {
        plain.push(id);
        continue;
      }
      const reads = stops(metal).map((paint) => contrastRatio(paint, t.bg));
      expect(Math.max(...reads) / Math.min(...reads), `${id}: its light`).toBeGreaterThan(1.35);
      // It ends as it begins, so that it can go on past its end with no edge.
      expect(stops(metal)[0], id).toBe(stops(metal).at(-1));
    }
    // Red is LIVE's alone: the red colours have a metal of their own since every colour got one (the owner, 23 Dec).
    expect(plain).toEqual(['s54', 's01', 's02']);
  });

  it('has room round its letters for what stands over and under the line, and takes no more room for it', () => {
    const metal = css.slice(css.indexOf('& .today-greeting,\n'));
    expect(metal).toContain('margin: -0.25em -0.1em;');
    expect(metal).toContain('padding: 0.25em 0.1em;');
    // The words' own colour where a colour says no metal, and never nothing.
    expect(metal).toContain('var(--console-big, var(--color-fg), var(--color-fg))');
    // Never where the computer draws in its own colours, or asks for more contrast.
    const rule = css.slice(0, css.indexOf('background-clip: text'));
    expect(rule.slice(rule.lastIndexOf('@media'))).toMatch(
      /^@media \(forced-colors: none\) and \(prefers-contrast: no-preference\)/u,
    );
  });

  it('is painted once: while its words unfold they alone wear the metal, and the line draws none under them', () => {
    expect(css).toMatch(/& \.today-greeting:has\(\.word31\) \{\s*background-image: none;\s*\}/u);
  });

  it('has a light the hand moves: the metal alone goes along, in 400 ms back, and only where movement is on', () => {
    // As motion/showpieces/headline-light.test.ts works with it.
    expect(css).toContain('background-image: linear-gradient(100deg, var(--console-big');
    expect(css).toContain('background-size: 7.6em 100%;');
    expect(css).toContain('background-position-x: var(--light31, 0em);');
    const moves = css.slice(css.indexOf('var(--light31, 0em)'));
    expect(moves).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) and \(forced-colors: none\) \{\s*html\[data-console-motion30='on'\] \.today-greeting \{\s*transition: background-position-x 400ms/u,
    );
    // Nothing of it moves by itself, and no letter does.
    expect(moves).not.toMatch(/animation|filter|transform|translate/u);
    const pointer = readFileSync(
      join(__dirname, '../../../../src/renderer/src/motion/console/console-pointer-bindings.ts'),
      'utf8',
    );
    expect(pointer).toContain('headline.follow(flourish31() ? target : null, e.clientX);');
  });

  it('is one line that always fits: 7.39 letters’ heights of words, in hundredths of the middle', () => {
    const rule = /\.today-greeting \{([^}]*)\}/u.exec(css)?.[1] ?? '';
    expect(rule).toContain('white-space: nowrap;');
    const share = Number(/font-size: min\(var\(--today-big\), ([\d.]+)cqi\)/u.exec(rule)?.[1]);
    expect(share * 7.39).toBeLessThan(98);
    // 1.6 times what it was (46 px) where there is room.
    expect(Number(/--today-big: ([\d.]+)rem/u.exec(rule)?.[1]) * 16).toBeCloseTo(46 * 1.6, 0);
  });
});
