import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../shared/engine/state';
import { LOWER_THIRD_29_IDS } from '../../../../shared/lower-thirds/lower-third';
import { animationById, cutIntoUnits } from '../../../../shared/lower-thirds/designs/lower-third-animations';
import { lowerThirdLiveLength } from '../../../../shared/lower-thirds/lifecycle/lower-third-live';
import { resolveLowerThirdTier } from '../../../../shared/lower-thirds/lifecycle/lower-third-tier';
import { DEFAULT_LOWER_THIRD_LOOK, type LowerThirdInput } from '../../../../shared/lower-thirds/lower-thirds';
import { shownLines } from '../../../../shared/lower-thirds/lower-third-words';
import { ltMotion29, type LtMotion29 } from '../../../../shared/lower-thirds/motion/kit/contract';
import { LowerThirdView } from '../../render/lower-third/LowerThirdView';
import { previewPhaseLength } from './StudioPreview';

vi.mock('../../render/lower-third/max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * The studio's preview times its in and out as the screens do (D145, SC-RVSEAM-REPORT-3): where a reviewed alpha.29
 * motion draws its in or out, that motion's own length (plate-shutter's 700/420), not its reviewed item's (800/560).
 * The preview took the reviewed item's, so its rounds waited past the end of an in and an out the screen had finished.
 */

const lines = ['Placeholder name', 'Placeholder role'];
const canvas = { width: 1920, height: 1080 };
const inputOf = (animation: string, outAnimation?: string): LowerThirdInput => ({
  lines,
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'hall',
  animation,
  ...(outAnimation !== undefined && { outAnimation }),
});
/** The reviewed item's own length, as the shared lifecycle gives it (no alpha.29 motion over it). */
function reviewedLength(input: LowerThirdInput, phase: 'in' | 'out'): number {
  const animation = animationById(
    phase === 'out' ? (input.outAnimation ?? input.animation) : input.animation,
  );
  const units = cutIntoUnits(shownLines(input.lines), animation).units;
  return lowerThirdLiveLength(animation, phase, units, { ...resolveLowerThirdTier(input), movement: 'bold' });
}
const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`no alpha.29 motion for ${id}`);
  return motion;
};
const ownLength = (motion: LtMotion29, phase: 'in' | 'out', reviewed: number) =>
  motion.owns.includes(phase) ? (phase === 'in' ? motion.inMs : motion.outMs) : reviewed;
const phaseOf = (html: string) => /data-lt-phase="([a-z]+)"/u.exec(html)?.[1];
const draw = (props: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, { layer: null, off: null, canvas, place: 'hall', ...props }),
  );

describe("the studio's preview times a reviewed alpha.29 motion by its own in and out", () => {
  it('the case is real: plate-shutter draws 700/420 over a reviewed item of 800/560, and more differ', () => {
    const input = inputOf('plate-shutter');
    expect([motionOf('plate-shutter').inMs, motionOf('plate-shutter').outMs]).toEqual([700, 420]);
    expect([reviewedLength(input, 'in'), reviewedLength(input, 'out')]).toEqual([800, 560]);
    const differ = LOWER_THIRD_29_IDS.filter((id) =>
      (['in', 'out'] as const).some((phase) => {
        const reviewed = reviewedLength(inputOf(id), phase);
        return ownLength(motionOf(id), phase, reviewed) !== reviewed;
      }),
    );
    expect(differ.length).toBeGreaterThan(1);
  });

  it.each(LOWER_THIRD_29_IDS.map((id) => [id]))('%s: Bold is its motion’s own, Calm 250/180', (id) => {
    const motion = motionOf(id);
    const input = inputOf(id);
    for (const phase of ['in', 'out'] as const) {
      expect(previewPhaseLength(input, phase, 'bold'), `bold ${phase}`).toBe(
        ownLength(motion, phase, reviewedLength(input, phase)),
      );
      expect(previewPhaseLength(input, phase, 'calm'), `calm ${phase}`).toBe(phase === 'in' ? 250 : 180);
    }
    // Saved with an out of its own: that out's length, which the motion does not draw.
    const withOut = inputOf(id, 'fade-steady');
    expect(previewPhaseLength(withOut, 'out', 'bold'), 'own out').toBe(reviewedLength(withOut, 'out'));
    expect(previewPhaseLength(withOut, 'in', 'bold'), 'in, own out').toBe(
      ownLength(motion, 'in', reviewedLength(withOut, 'in')),
    );
  });

  it.each(LOWER_THIRD_29_IDS.map((id) => [id]))(
    '%s: the screen comes in, lands, goes out and is gone at the preview’s own deadlines',
    (id) => {
      const input = inputOf(id);
      const inMs = previewPhaseLength(input, 'in', 'bold');
      const outMs = previewPhaseLength(input, 'out', 'bold');
      const shown: LowerThirdLayer = { ...input, id: 'placeholder', shownAt: 0 };
      expect(phaseOf(draw({ layer: shown, frozenAt: inMs - 1 })), 'in').toBe('in');
      expect(phaseOf(draw({ layer: shown, frozenAt: inMs })), 'still').toBe('still');
      expect(phaseOf(draw({ off: { layer: shown, at: 5000 }, frozenAt: 5000 + outMs - 1 })), 'out').toBe(
        'out',
      );
      expect(draw({ off: { layer: shown, at: 5000 }, frozenAt: 5000 + outMs }), 'gone').not.toContain(
        'data-lt-phase',
      );
    },
  );
});
