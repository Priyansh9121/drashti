import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/colours/approved-appearance';
import { APPROVED_COLOURS_30, approvedConsoleVars30 } from '../../shared/appearance/colours/approved-look';
import { appearanceVars } from '../../shared/appearance/colours/vars';
import { contrastRatio, over } from '../../shared/words/contrast';

/** The card is nearly solid, so what the sky does behind it never takes its words (lock-card.css, access-world.css). */
it('in every colour the card’s words are 7 : 1 at least, before the brightest sky and the darkest', () => {
  const css = readFileSync(new URL('../../renderer/src/access/lock-card.css', import.meta.url), 'utf8');
  const solid = [...css.matchAll(/var\(--color-panel\) (\d+)%/gu)].map(([, share]) => Number(share) / 100);
  expect(solid.length).toBeGreaterThan(0);
  expect(APPROVED_APPEARANCES_30.length).toBeGreaterThan(1);
  for (const appearance of APPROVED_APPEARANCES_30) {
    const paints = APPROVED_COLOURS_30.find((colour) => colour.id === appearance.id)?.t;
    if (!paints) throw new Error(`No paints for ${appearance.id}`);
    const vars: Record<string, string> = { ...appearanceVars(appearance), ...approvedConsoleVars30(paints) };
    const paint = (name: string) => vars[`--color-${name}`] ?? '';
    for (const sky of ['#ffffff', '#05070d'])
      for (const word of ['fg', 'muted', 'faint'])
        expect(
          contrastRatio(paint(word), over(paint('panel'), Math.min(...solid), sky)),
          `${appearance.name}, ${word} over ${sky}`,
        ).toBeGreaterThanOrEqual(7);
  }
});
