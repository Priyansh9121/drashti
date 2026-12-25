import { describe, expect, it } from 'vitest';
import {
  lowerThirdTakeoverFrame,
  lowerThirdTakeoverFromFaces,
  lowerThirdTakeoverLength,
} from '../lifecycle/lower-third-live';
import { sampleLtBox29, sampleLtFromBox29 } from '../motion/kit/conformance';
import type { LtMotion29 } from '../motion/kit/contract';
import { ltMotion29, ltMotionIds29 } from '../motion/kit/index';

/*
 * sc-ltv2 (sweep A178): while an item draws its own takeover, the outgoing band's words follow the item's fromWords,
 * and its plate (its reading ground) stays under them until they are gone, as the general takeover's does.
 */

const OPTIONS = { tier: 'max', movement: 'bold', reduced: false } as const;
const TAKERS = ltMotionIds29()
  .map((id) => ltMotion29(id))
  .filter((motion): motion is LtMotion29 => motion?.owns.includes('takeover') === true);

/** The outgoing band's general faces and the item's fromWords, at its takeover's ms (the view's clock: LowerThirdView). */
function at(motion: LtMotion29, ms: number) {
  const generic = lowerThirdTakeoverLength(OPTIONS);
  const general = lowerThirdTakeoverFrame((ms * generic) / motion.takeoverMs, OPTIONS).from;
  const fromWords = motion.frame('takeover', ms, {
    box: sampleLtBox29(),
    movement: 'bold',
    reduced: false,
    from: sampleLtFromBox29(),
  }).fromWords;
  return { general, fromWords };
}
const times = (motion: LtMotion29) =>
  Array.from({ length: 41 }, (_, i) => Math.round((motion.takeoverMs * i) / 40));

describe('the outgoing plate stays under the outgoing words while an item draws its own takeover (A178)', () => {
  it('the general takeover never takes the plate from under its words; the items say their own words', () => {
    for (let ms = 0; ms <= lowerThirdTakeoverLength(OPTIONS); ms += 15) {
      const { from } = lowerThirdTakeoverFrame(ms, OPTIONS);
      expect(from.plate).toBeGreaterThanOrEqual(from.words);
    }
    // The case is real: with the general plate under an item's own (later) fromWords, the outgoing words would
    // stand over a ground already going (the view's faces before this change).
    const under = TAKERS.filter((motion) =>
      times(motion).some((ms) => {
        const { general, fromWords } = at(motion, ms);
        return fromWords !== undefined && general.plate < fromWords - 1e-6;
      }),
    );
    expect(under.length).toBeGreaterThan(0);
  });

  it.each(TAKERS.map((motion) => [motion.id, motion] as const))(
    '%s: the outgoing faces keep the plate at least as strong as the outgoing words, all through',
    (_id, motion) => {
      for (const ms of times(motion)) {
        const { general, fromWords } = at(motion, ms);
        if (fromWords === undefined) continue;
        const faces = lowerThirdTakeoverFromFaces(general, fromWords);
        expect(faces.words).toBe(fromWords);
        expect(faces.plate, `${String(ms)} ms`).toBeGreaterThanOrEqual(fromWords);
        // Nothing else changes: the ornament as the general takeover's, the plate never below it.
        expect(faces.ornament).toBe(general.ornament);
        expect(faces.plate).toBeGreaterThanOrEqual(general.plate);
      }
    },
  );
});
