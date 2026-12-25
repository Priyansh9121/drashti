import { describe, expect, it } from 'vitest';
import { contrastRatio, deltaE00, VISIONS } from '../../words/contrast';
import type { Appearance } from '../colours/appearances';
import { BLACK, BUILT_IN, WHITE } from '../colours/appearances';
import { madeAppearance } from '../colours/derive';
import { FLAME_APART, FLAME_GROUNDS, FLAME_SHADES, flameProblems, nextFlame } from './flame';
import { hexToOklch } from '../colours/oklch';
import { OWN_SAMPLES } from '../colours/own-samples.fixture';
import { BHAGWA_HUES, inHues, SIGNAL_CHROMA, SIGNAL_MIN } from '../colours/signals';
import { appearanceVars } from '../colours/vars';

/*
 * Next's flame line (alpha.28, P12 Signature 3; the owner's "a NEXT colour for next"): bhagwa along Next's foot, a mark
 * at 3:1 on the primary's fills inside it, never taken for LIVE, ON AIR or a warning; where no bhagwa reads on a look's
 * own Next, under it on the panel in the look's own `next` (3:1 on every surface, rules.ts).
 */

const apart = (x: string, y: string) => Math.min(...VISIONS.map((v) => deltaE00(x, y, v)));
const isBhagwa = (hex: string) => {
  const c = hexToOklch(hex);
  return inHues(c.h, BHAGWA_HUES) && c.c >= SIGNAL_CHROMA;
};

describe('Next’s flame (alpha.28, Signature 3)', () => {
  it('its shades are Signature 3’s bhagwa', () => {
    for (const shade of FLAME_SHADES) expect(isBhagwa(shade), shade).toBe(true);
  });

  it('Black and White: a bhagwa inside Next, measured', () => {
    expect(nextFlame(BLACK)).toBe('#7a3100');
    // On White's light cream (alpha.28, “this is tooo white”) its next is the paper looks' dark bhagwa: the first shade.
    expect(nextFlame(WHITE)).toBe('#f9901f');
  });

  it.each([...BUILT_IN, ...OWN_SAMPLES].map((a) => [a.name, a] as const))(
    '%s: inside Next a bhagwa at 3:1 on its fills and 10 from LIVE, its frame, ON AIR and a warning; or under it in its own next',
    (_name, a: Appearance) => {
      const flame = nextFlame(a);
      const vars = appearanceVars(a);
      if (flame === null) {
        expect(vars['--next-flame']).toBe('transparent');
        expect(vars['--next-flame-under']).toBe(a.colours.next);
        return;
      }
      expect(isBhagwa(flame), `${a.name}: ${flame}`).toBe(true);
      for (const g of FLAME_GROUNDS)
        expect(contrastRatio(flame, a.colours[g]), `${a.name}: on ${g}`).toBeGreaterThanOrEqual(3);
      for (const s of FLAME_APART)
        expect(apart(flame, a.colours[s]), `${a.name}: vs ${s}`).toBeGreaterThanOrEqual(SIGNAL_MIN);
      expect(flameProblems(a, flame)).toEqual([]);
      expect(vars['--next-flame']).toBe(flame);
      expect(vars['--next-flame-under']).toBe('transparent');
    },
  );

  it('one’s own appearances: a flame on either side, never a colour that breaks a rule', () => {
    for (const base of ['dark', 'light'] as const)
      for (const accent of ['#d0302f', '#16a3a0', '#3a6fd8', '#8e4ec6', '#2f9e44', '#e8590c']) {
        const a = madeAppearance('own-flame', 'Flame', base, accent);
        const flame = nextFlame(a);
        if (flame !== null) expect(flameProblems(a, flame)).toEqual([]);
        const vars = appearanceVars(a);
        expect([vars['--next-flame'], vars['--next-flame-under']]).toContain('transparent');
      }
  });
});
