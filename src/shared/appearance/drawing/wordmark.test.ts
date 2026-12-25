import { describe, expect, it } from 'vitest';
import { contrastRatio, deltaE00, VISIONS } from '../../words/contrast';
import type { Appearance } from '../colours/appearances';
import { BLACK, BUILT_IN, WHITE } from '../colours/appearances';
import { OWN_SAMPLES } from '../colours/own-samples.fixture';
import { appearanceVars } from '../colours/vars';
import { BRAND, GUJARATI_NAME, headerGrounds, wordmarkColours } from './wordmark';

/*
 * The Gujarati name beside "Drashti" (alpha.28, Signature 3; the owner: "Yes, દૃષ્ટિ (Recommended)"): velvet maroon
 * behind a throne-gold rule, measured from his opening photo, wherever they read on an appearance's top bar; brand
 * only, never taken for LIVE. Its words at 4.5:1 and its rule at 3:1 on every point of the top bar, as the top bar's own
 * words and controls are measured (rules.ts).
 */

const apart = (x: string, y: string) => Math.min(...VISIONS.map((v) => deltaE00(x, y, v)));

describe('the Gujarati name in the top bar (alpha.28, Signature 3)', () => {
  it('is દૃષ્ટિ, the dictionary’s spelling, in its composed form', () => {
    expect(GUJARATI_NAME).toBe('દૃષ્ટિ');
    expect(GUJARATI_NAME).toBe(GUJARATI_NAME.normalize('NFC'));
    // Each character is in the Basic Multilingual Plane, so each UTF-16 unit is one code point.
    expect(
      Array.from({ length: GUJARATI_NAME.length }, (_, i) => GUJARATI_NAME.charCodeAt(i).toString(16)),
    ).toEqual(['aa6', 'ac3', 'ab7', 'acd', 'a9f', 'abf']);
  });

  it('Black and White: the brand’s maroon behind its gold, the dark one’s and the light one’s', () => {
    expect(wordmarkColours(BLACK)).toEqual({ name: BRAND.maroon.dark, rule: BRAND.gold.dark });
    // On White's light cream (alpha.28; the owner: “this is tooo white”) the light gold is 2.71:1: the rule
    // takes the top bar's control edge, as on any look where the gold does not read.
    expect(wordmarkColours(WHITE)).toEqual({
      name: BRAND.maroon.light,
      rule: WHITE.decoration['header-field'],
    });
  });

  it.each([...BUILT_IN, ...OWN_SAMPLES].map((a) => [a.name, a] as const))(
    '%s: its name reads at 4.5:1 and its rule is seen at 3:1 on every point of the top bar, and neither is taken for LIVE when it is the brand’s',
    (_name, a: Appearance) => {
      const { name, rule } = wordmarkColours(a);
      for (const ground of headerGrounds(a)) {
        expect(contrastRatio(name, ground), `${a.name}: ${name} on ${ground}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(rule, ground), `${a.name}: ${rule} on ${ground}`).toBeGreaterThanOrEqual(3);
      }
      const brand: string[] = [...Object.values(BRAND.maroon), ...Object.values(BRAND.gold)];
      for (const colour of [name, rule])
        if (brand.includes(colour)) {
          expect(apart(colour, a.colours.live), `${a.name}: ${colour} vs live`).toBeGreaterThanOrEqual(10);
          expect(
            apart(colour, a.colours['live-edge']),
            `${a.name}: ${colour} vs live-edge`,
          ).toBeGreaterThanOrEqual(10);
        } else expect([a.decoration['on-header'], a.decoration['header-field']], a.name).toContain(colour);
      const vars = appearanceVars(a);
      expect(vars['--wordmark']).toBe(name);
      expect(vars['--wordmark-rule']).toBe(rule);
    },
  );

  it('would see a failure: maroon on a maroon top bar is not used; the top bar’s own words are', () => {
    const maroonBar: Appearance = {
      ...WHITE,
      decoration: { ...WHITE.decoration, header: '#5e0511', 'header-2': '#5e0511', 'on-header': '#ffffff' },
    };
    expect(contrastRatio(BRAND.maroon.light, '#5e0511')).toBeLessThan(4.5);
    expect(wordmarkColours(maroonBar).name).not.toBe(BRAND.maroon.light);
    expect(contrastRatio(wordmarkColours(maroonBar).name, '#5e0511')).toBeGreaterThanOrEqual(4.5);
  });
});
