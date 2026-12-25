import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { parts31, said31, saying31 } from '../../../../src/main/testing/style-rules/glass';
import {
  declarationsOf,
  windowStyleRules,
} from '../../../../src/main/testing/style-rules/window-style-rules';

/*
 * alpha.31's glass (styles/buttons.css, --g31-…; the owner's picture 27, "liquid glass"): a point of light, the light
 * gathered at its foot, a thick edge and a ring of the colour's metal. What wears it is measured in glass31-levels,
 * glass31-switches and glass-menus.test.ts.
 */
const GLASS = 'styles/buttons.css';
/** The steel ball's shape, the one gradient of a bead: timed without a graphics chip (tests/e2e/helpers/seeing/measured-ways.ts). */
const BALL = /^radial-gradient\(\s*62% 62% at 38% 26%, #ffffff, .+ 45%, .+ 100%\s*\)$/u;

it('is one gradient at most, and lines without a blur: no way of drawing that an old computer was not timed at', () => {
  const lines = parts31(said31(GLASS, '--g31-bright:')['--g31-lit'] ?? '');
  const beads: string[] = [];
  for (const { selectors, body } of saying31('var(--g31-')) {
    const said = Object.fromEntries(declarationsOf(body).map((d) => [d.property, d.value]));
    const drawn = (said['background'] ?? '').replace(' !important', '');
    if (drawn !== '' && drawn !== 'var(--console-knob)') {
      expect(parts31(drawn), selectors.join()).toHaveLength(1);
      expect(drawn, selectors.join()).toMatch(BALL);
      beads.push(selectors.join());
    }
    lines.push(...parts31(said['box-shadow'] ?? '').filter((line) => line.startsWith('inset')));
  }
  expect(beads).toHaveLength(2);
  expect(lines.length).toBeGreaterThan(10);
  for (const line of lines)
    expect(line).toMatch(/^inset 0 (?:0|-?\d+px) 0 (?:\d+px )?(?:var|rgb|light-dark)\(/u);
});

it('costs no layer, and nothing of it moves by itself', () => {
  for (const { selectors, body } of saying31('var(--g31-'))
    expect(body, selectors.join()).not.toMatch(
      /(?:^|; |-)(?:filter|mask|will-change|animation|transition|transform|opacity|width|height|inset|margin|padding|z-index)\b[^:]*: /u,
    );
});

it('is not worn in forced colours or in more contrast; one’s own colour wears it too', () => {
  for (const { media, selectors, body } of [...saying31('--g31-bright:'), ...saying31('var(--g31-')]) {
    expect(media[0], body).toBe('@media (forced-colors: none) and (prefers-contrast: no-preference)');
    for (const selector of selectors) {
      expect(selector).toContain('[data-appearance]');
      expect(selector).not.toContain('own-');
      expect(selector).toContain('body:is(.operator, .editor, [data-console-private30])');
    }
  }
});

it('nothing in a window blurs what is behind it: an old computer would draw it again at every frame of a video', () => {
  for (const { file, body } of windowStyleRules()) expect(body, file).not.toContain('backdrop-filter');
  const root = join(import.meta.dirname, '../../../../src/renderer/src');
  for (const file of (readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx?$/u.test(f)))
    if (!/\.test\.tsx?$/u.test(file))
      expect(
        /backdrop-(?:blur|filter)|backdropFilter/u.test(readFileSync(join(root, file), 'utf8')),
        file,
      ).toBe(false);
});
