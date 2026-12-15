/**
 * Cross-item decisions the lead took for the owner (overnight delegation, 15 Dec) on the alpha.29 lifecycles
 * (M29-OWNER-LOOK.md, Part 1). Item tests pin each item; this file pins the one shared number across items.
 */
import { describe, expect, it } from 'vitest';
import './index';
import { ltMotion29, ltMotionIds29, type LtMotion29 } from './contract';
import { sampleLtContext29 } from './conformance';
import { WORD_CROSSFADE_29 } from '../lower-third-lifecycle-core-29';

const lifecycles = (): LtMotion29[] =>
  ltMotionIds29()
    .map((id) => ltMotion29(id))
    .filter((m): m is LtMotion29 => m?.kind === 'lifecycle');

/** The bold loop's moving nodes: the peak opacity of every node whose opacity changes during the loop. */
function boldLoopPeak(motion: LtMotion29): number {
  const ctx = sampleLtContext29();
  const seen = new Map<string, number[]>();
  for (let ms = 0; ms <= motion.loopMs; ms += 25) {
    for (const n of motion.frame('still', ms, ctx).nodes ?? []) {
      const list = seen.get(n.id) ?? [];
      list.push(n.opacity ?? 1);
      seen.set(n.id, list);
    }
  }
  let peak = 0;
  for (const ops of seen.values()) {
    if (ops.every((op) => op === ops[0])) continue; // a static part, not a loop highlight
    peak = Math.max(peak, ...ops);
  }
  return peak;
}

describe('D1: one bold loop peak (0.1) for all 23 lifecycles', () => {
  it('the shared number is the JSON loopOpacityMax', () => {
    expect(WORD_CROSSFADE_29.loopOpacityMax).toBe(0.1);
  });

  it('there are 23 lifecycles and no moving loop node in any of them rises above 0.1', () => {
    const all = lifecycles();
    expect(all).toHaveLength(23);
    for (const motion of all) {
      expect({ id: motion.id, over: boldLoopPeak(motion) > 0.1 + 1e-12 }).toEqual({
        id: motion.id,
        over: false,
      });
    }
  });

  it.each([
    'hairline-centre',
    'double-hairline',
    'tab-pop-slide',
    'split-meet',
    'sidebar-rise',
    'corner-brackets',
    'ribbon-left',
    'ribbon-unfold',
  ])('%s (was 0.35 / 0.3) now peaks at exactly 0.1', (id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`not registered: ${id}`);
    expect(boldLoopPeak(motion)).toBeCloseTo(0.1, 12);
  });
});
