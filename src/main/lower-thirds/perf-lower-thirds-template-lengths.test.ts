import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_29_IDS } from '../../shared/lower-thirds/lower-third';
import { LOWER_THIRD_ANIMATIONS } from '../../shared/lower-thirds/designs/lower-third-animations';
import { CHOREOGRAPHY_IDS } from '../../shared/lower-thirds/designs/lower-third-choreographies';
import { DESIGN_MOTIONS } from '../../shared/lower-thirds/designs/lower-third-design-motions';
import { TEMPLATE_DESIGNS_29 } from '../../shared/lower-thirds/templates/lower-third-template-data';
import { TEMPLATE_ANIMATION_KEYS_29 } from '../../shared/lower-thirds/templates/lower-third-template-registration';
import { type LowerThird, lowerThirdInputSchema } from '../../shared/lower-thirds/lower-thirds';
import { rowVerdict } from './perf-lower-thirds';

/*
 * The Performance check scores a template's in and out over its own plan's lengths, as the screens draw them, when a
 * row comes without its lengths (SC-RVSEAM finding 9), whatever animation or out it is saved with. It took the saved
 * animation's: a slow one marked a template's whole, smooth in as dropping frames, and a quick one passed an in the
 * screen cut short.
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
const screens = [{ fps: 60, name: 'the hall screen' }];
/** A phase a 60 fps screen drew smoothly for so long. */
const drawn = (ms: number) => ({ frames: Math.round((ms * 60) / 1000), ms, worst: 17 });

describe("a template's row is scored over its own in and out", () => {
  it('the case is real: a whole phase drawn smoothly passes, one cut to half does not', () => {
    const own = { in: 760, out: 460, takeover: 0 };
    const row = (lengths: typeof own) => ({
      measure: 'phases' as const,
      lowerThird: { id: 'perf-lt-placeholder' } as LowerThird,
      lengths,
    });
    const seen = (share: number) => [
      { 'placeholder|in': drawn(own.in * share), 'placeholder|out': drawn(own.out * share) },
    ];
    expect(rowVerdict(row(own), seen(1), screens).smooth).toBe(true);
    expect(rowVerdict(row(own), seen(0.5), screens).smooth).toBe(false);
    expect(SAVED.length).toBe(749);
  });

  it.each(designs)('%s: with every animation and out it can be saved with', (_, design) => {
    const input = lowerThirdInputSchema.parse(design.template.input);
    const { in: inPlan, out: outPlan } = design.motion.plan;
    const own = { in: inPlan.ms, out: outPlan.ms, takeover: 0 };
    const id = 'perf-lt-template-' + design.id;
    for (const share of [1, 0.5]) {
      const seen = [
        {
          [`template-${design.id}|in`]: drawn(inPlan.ms * share),
          [`template-${design.id}|out`]: drawn(outPlan.ms * share),
        },
      ];
      const want = rowVerdict(
        { measure: 'phases', lowerThird: { ...input, id }, lengths: own },
        seen,
        screens,
      );
      expect(want.smooth, `${String(share)} of its plan`).toBe(share === 1);
      for (const saved of SAVED)
        for (const [how, lowerThird] of [
          ['saved', { ...input, id, animation: saved, outAnimation: saved }],
          ['out', { ...input, id, outAnimation: saved }],
        ] as const)
          expect(
            rowVerdict({ measure: 'phases', lowerThird }, seen, screens),
            `${how} ${saved}, ${String(share)} of its plan`,
          ).toEqual(want);
    }
  });
});
