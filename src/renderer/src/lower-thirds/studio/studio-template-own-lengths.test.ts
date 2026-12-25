import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_29_IDS } from '../../../../shared/lower-thirds/lower-third';
import {
  isLowerThirdAnimation,
  LOWER_THIRD_ANIMATIONS,
} from '../../../../shared/lower-thirds/designs/lower-third-animations';
import { CHOREOGRAPHY_IDS } from '../../../../shared/lower-thirds/designs/lower-third-choreographies';
import { DESIGN_MOTIONS } from '../../../../shared/lower-thirds/designs/lower-third-design-motions';
import { TEMPLATE_DESIGNS_29 } from '../../../../shared/lower-thirds/templates/lower-third-template-data';
import { TEMPLATE_ANIMATION_KEYS_29 } from '../../../../shared/lower-thirds/templates/lower-third-template-registration';
import { lowerThirdInputSchema } from '../../../../shared/lower-thirds/lower-thirds';
import { previewPhaseLength } from './StudioPreview';

/*
 * The studio's preview runs a template's in and out at its own plan's lengths, as the screens do (SC-RVSEAM finding 9),
 * whatever animation or out it is saved with. It took the saved animation's: a Pro or Max template saved with a quick
 * one had its in cut short and jumped to its hold; with a slow one it sat at its end pose, or past its out.
 */

// Every animation a lower third can be saved with: the library, alpha.17's design moves, alpha.28's choreographies,
// the reviewed alpha.29 motions and the templates' own.
const SAVED = [
  ...new Set([
    ...LOWER_THIRD_ANIMATIONS.map((animation) => animation.id),
    ...Object.keys(DESIGN_MOTIONS),
    ...CHOREOGRAPHY_IDS,
    ...LOWER_THIRD_29_IDS,
    ...TEMPLATE_ANIMATION_KEYS_29,
  ]),
];
const designs = TEMPLATE_DESIGNS_29.map((design) => [design.id, design] as const);

describe("a template's in and out in the studio's preview are its own plan's", () => {
  it('the case is real: every one can be saved, and a Standard plan is the whole fade', () => {
    expect(SAVED.length).toBe(749);
    expect(SAVED.filter((id) => !isLowerThirdAnimation(id))).toEqual([]);
    for (const design of TEMPLATE_DESIGNS_29.filter((d) => d.template.tier === 'standard'))
      expect([design.motion.plan.in.ms, design.motion.plan.out.ms], design.id).toEqual([250, 180]);
  });

  it.each(designs)('%s: with every animation and out it can be saved with, Bold and Calm', (_, design) => {
    const input = lowerThirdInputSchema.parse(design.template.input);
    for (const id of SAVED)
      for (const [how, saved] of [
        ['saved', { ...input, animation: id, outAnimation: id }],
        ['out', { ...input, outAnimation: id }],
      ] as const)
        for (const phase of ['in', 'out'] as const) {
          expect(previewPhaseLength(saved, phase, 'bold'), `${how} ${id} ${phase} bold`).toBe(
            design.motion.plan[phase].ms,
          );
          expect(previewPhaseLength(saved, phase, 'calm'), `${how} ${id} ${phase} calm`).toBe(
            phase === 'in' ? 250 : 180,
          );
        }
  });
});
