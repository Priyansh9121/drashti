import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import {
  animationById,
  animationLength,
  cutIntoUnits,
} from '../../../../../shared/lower-thirds/designs/lower-third-animations';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import { lowerThirdInputSchema } from '../../../../../shared/lower-thirds/lower-thirds';
import { shownLines } from '../../../../../shared/lower-thirds/lower-third-words';
import { LowerThirdView } from '../LowerThirdView';
import { loadTemplateDesigns29 } from '../template/template-designs';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * A template on a screen runs its in and out at its own plan's lengths, whatever animation or out it is saved with
 * (SC-RVSEAM finding 9). The screen took the saved animation's while the template's own scene ran its plan: a quick
 * one cut a Pro or Max template's in short and jumped it to its hold, and ended its out before its scene had; a slow
 * one held it at its end pose before its hold, and drew nothing for the rest of a long out.
 */

const canvas = { width: 1920, height: 1080 };
const lines = ['Placeholder name', 'Placeholder role'];
const phaseOf = (html: string) => /data-lt-phase="([a-z]+)"/u.exec(html)?.[1];
const draw = (props: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, { layer: null, off: null, canvas, place: 'hall', ...props }),
  );
/** The quickest library animation and the slowest, each other than every template's plan. */
const QUICK = 'fade-quick';
const SLOW = 'letter-type-band-fade-slow';
const boldLength = (id: string, phase: 'in' | 'out') => {
  const animation = animationById(id);
  return animationLength(animation, phase, cutIntoUnits(shownLines(lines), animation).units, 'bold');
};

describe("a template's in and out on a screen are its own plan's", () => {
  beforeAll(async () => {
    await loadTemplateDesigns29();
  });

  it('the case is real: the quick one is shorter than every plan, the slow one longer', () => {
    for (const design of TEMPLATE_DESIGNS_29.filter((d) => d.template.tier !== 'standard'))
      for (const phase of ['in', 'out'] as const) {
        expect(boldLength(QUICK, phase), `${design.id} ${phase}`).toBeLessThan(design.motion.plan[phase].ms);
        expect(boldLength(SLOW, phase), `${design.id} ${phase}`).toBeGreaterThan(
          design.motion.plan[phase].ms,
        );
      }
  });

  it.each(TEMPLATE_DESIGNS_29.map((design) => [design.id, design] as const))(
    '%s: coming in, landed, going out and gone at its own lengths',
    (_, design) => {
      const input = lowerThirdInputSchema.parse(design.template.input);
      const own = design.motion.plan;
      const saved = [QUICK, SLOW];
      // A reviewed alpha.29 motion and an alpha.28 Max choreography on one of each tier's templates.
      if (design === TEMPLATE_DESIGNS_29.find((d) => d.template.tier === design.template.tier))
        saved.push('plate-shutter', 'lt28-golden-streak');
      for (const animation of saved) {
        const shown: LowerThirdLayer = {
          ...input,
          id: `template-${animation}`,
          animation,
          outAnimation: animation,
          lines,
          shownAt: 0,
        };
        const cases = [
          [{ layer: shown, frozenAt: own.in.ms - 1 }, 'in'],
          [{ layer: shown, frozenAt: own.in.ms }, 'still'],
          [{ off: { layer: shown, at: 5000 }, frozenAt: 5000 + own.out.ms - 1 }, 'out'],
        ] as const;
        for (const [props, phase] of cases) {
          const html = draw(props);
          expect(phaseOf(html), `${animation}: ${phase}`).toBe(phase);
          expect(html, `${animation}: ${phase}`).toContain(`data-lt-template="${design.id}"`);
        }
        // Gone: the screen's empty layer, no lower third in it.
        const gone = draw({ off: { layer: shown, at: 5000 }, frozenAt: 5000 + own.out.ms });
        expect(gone, `${animation}: gone`).not.toContain('data-lt-');
      }
    },
  );
});
