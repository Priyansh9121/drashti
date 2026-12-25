import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_ANIMATIONS } from '../designs/lower-third-animations';
import { LOWER_THIRD_MOTIONS } from './lower-third-styles';
import { TEMPLATE_DESIGNS_29 } from './lower-third-template-data';
import { templateSceneFrame29 } from './lower-third-template-scene-frame';
import { resolveLowerThirdTier } from '../lifecycle/lower-third-tier';

/*
 * A template draws its own look, whatever animation, exit or background motion it is saved with (SC-RVSEAM finding
 * 7). Those never change its tier: a Standard template saved with a Pro or Max animation took that tier, and as it has
 * no loop or takeover of its own, its clock had no frame to draw while it was up.
 */

const designs = TEMPLATE_DESIGNS_29.map((design) => [design.id, design] as const);
// A Max choreography (alpha.28's): saved like any animation, though the library list leaves those out.
const MAX_ANIMATION = 'lt28-golden-streak';
const SAVED_ANIMATIONS = [...LOWER_THIRD_ANIMATIONS.map((animation) => animation.id), MAX_ANIMATION];

describe('a template keeps its own tier with any animation, exit or background motion it is saved with', () => {
  it.each(designs)('%s: its catalogue tier, in every way it can be saved', (_, design) => {
    const input = design.template.input;
    const own = resolveLowerThirdTier(input);
    expect(own.tier).toBe(design.template.tier);
    expect(own.drawing).toBe('tiered');
    for (const id of SAVED_ANIMATIONS) {
      expect(resolveLowerThirdTier({ ...input, animation: id, outAnimation: id }), id).toEqual(own);
      expect(resolveLowerThirdTier({ ...input, outAnimation: id }), `out ${id}`).toEqual(own);
    }
    for (const motion of LOWER_THIRD_MOTIONS)
      expect(resolveLowerThirdTier({ ...input, look: { ...input.look, motion } }), motion).toEqual(own);
  });

  it('a Standard template saved with a Pro or Max animation has a frame in every phase, Bold and Calm', () => {
    const standard = TEMPLATE_DESIGNS_29.filter((design) => design.template.tier === 'standard');
    expect(standard.length).toBeGreaterThan(0);
    expect(resolveLowerThirdTier({ animation: MAX_ANIMATION, look: {} }).tier).toBe('max');
    for (const design of standard)
      for (const id of ['plate-shutter', 'slide-left-steady', MAX_ANIMATION]) {
        const saved = resolveLowerThirdTier({ ...design.template.input, animation: id, outAnimation: id });
        for (const movement of ['bold', 'calm'] as const)
          for (const phase of ['in', 'hold', 'out', 'takeover'] as const)
            for (const ms of [0, 120, 5000]) {
              const options = { ...saved, movement, reduced: false };
              const what = `${design.id} with ${id}, ${movement}, ${phase} at ${String(ms)} ms`;
              expect(templateSceneFrame29(design, phase, ms, options), what).not.toBeNull();
            }
      }
  });
});
