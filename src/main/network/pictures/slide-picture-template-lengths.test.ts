import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState, type LowerThirdLayer } from '../../../shared/engine/state';
import { LOWER_THIRD_29_IDS } from '../../../shared/lower-thirds/lower-third';
import { LOWER_THIRD_ANIMATIONS } from '../../../shared/lower-thirds/designs/lower-third-animations';
import { CHOREOGRAPHY_IDS } from '../../../shared/lower-thirds/designs/lower-third-choreographies';
import { DESIGN_MOTIONS } from '../../../shared/lower-thirds/designs/lower-third-design-motions';
import { TEMPLATE_DESIGNS_29 } from '../../../shared/lower-thirds/templates/lower-third-template-data';
import { TEMPLATE_ANIMATION_KEYS_29 } from '../../../shared/lower-thirds/templates/lower-third-template-registration';
import { lowerThirdInputSchema } from '../../../shared/lower-thirds/lower-thirds';
import { slidePictureReadyAt } from './slide-picture';

/*
 * A phone's Save waits for a template's in and out as the screens draw them: its own plan's lengths, whatever
 * animation or out it is saved with (SC-RVSEAM finding 9). It waited for the saved animation's, so a Pro or Max template
 * saved with a quick one could be captured part-way through its in, and one saved with a slow one held the Save back
 * long after it had landed or gone. Placeholder states only.
 */

const NOW = 1_000_000;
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

const coming = (layer: LowerThirdLayer): EngineState => {
  const state = initialEngineState();
  return { ...state, layers: { ...state.layers, lowerThird: layer } };
};
const going = (layer: LowerThirdLayer): EngineState => ({
  ...initialEngineState(),
  lowerThirdOff: { layer, at: NOW },
});

describe("a phone's Save waits for a template's own in and out", () => {
  it('the case is real: nothing else is moving, and the template is still on its own', () => {
    expect(SAVED.length).toBe(749);
    expect(slidePictureReadyAt(initialEngineState(), NOW)).toBe(NOW);
    for (const design of TEMPLATE_DESIGNS_29)
      expect(design.template.input.look.motion, design.id).toBe('none');
  });

  it.each(designs)('%s: with every animation and out it can be saved with', (_, design) => {
    const input = lowerThirdInputSchema.parse(design.template.input);
    const { in: inPlan, out: outPlan } = design.motion.plan;
    for (const id of SAVED)
      for (const [how, saved] of [
        ['saved', { ...input, animation: id, outAnimation: id }],
        ['out', { ...input, outAnimation: id }],
      ] as const) {
        const layer: LowerThirdLayer = { ...saved, id: 'placeholder-template', shownAt: NOW };
        expect(slidePictureReadyAt(coming(layer), NOW), `${how} ${id} in`).toBe(NOW + inPlan.ms);
        expect(slidePictureReadyAt(going(layer), NOW), `${how} ${id} out`).toBe(NOW + outPlan.ms);
      }
  });
});
