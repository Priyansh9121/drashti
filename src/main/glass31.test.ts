import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { said31, saying31 } from './testing/glass31';
import { windowStyleRules } from './testing/window-style-rules';

/*
 * alpha.31's glass (styles/buttons31.css, --g31-…; the owner's picture 27, "liquid glass"): a point of light, the light
 * gathered at its foot, a thick edge and a ring of the colour's metal, by gradients alone. What wears it is measured in
 * glass31-levels, glass31-switches and glass31-menus.test.ts.
 */
const GLASS = 'styles/buttons31.css';

it('is gradients and lines alone: nothing of it costs a layer, and nothing of it moves by itself', () => {
  const room = said31(GLASS, '--g31-point:');
  for (const part of ['--g31-point', '--g31-gather', '--g31-thick'])
    expect(room[part], part).toMatch(/^radial-gradient\(/u);
  const worn = saying31('var(--g31-');
  for (const { selectors, body } of worn)
    expect(body, selectors.join()).not.toMatch(
      /(?:^|; |-)(?:filter|mask|will-change|animation|transition|transform|opacity|width|height|inset|margin|padding|z-index)\b[^:]*: /u,
    );
});

it('is not worn in forced colours, in more contrast, or in a colour of one’s own', () => {
  for (const { media, selectors, body } of [...saying31('--g31-point:'), ...saying31('var(--g31-')]) {
    expect(media[0], body).toBe('@media (forced-colors: none) and (prefers-contrast: no-preference)');
    for (const selector of selectors) {
      expect(selector).toContain(":not([data-appearance^='own-'])");
      expect(selector).toContain('body:is(.operator, .editor, [data-console-private30])');
    }
  }
});

it('nothing in a window blurs what is behind it: an old computer would draw it again at every frame of a video', () => {
  for (const { file, body } of windowStyleRules()) expect(body, file).not.toContain('backdrop-filter');
  const root = join(import.meta.dirname, '../renderer/src');
  for (const file of (readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx?$/u.test(f)))
    if (!/\.test\.tsx?$/u.test(file))
      expect(
        /backdrop-(?:blur|filter)|backdropFilter/u.test(readFileSync(join(root, file), 'utf8')),
        file,
      ).toBe(false);
});
