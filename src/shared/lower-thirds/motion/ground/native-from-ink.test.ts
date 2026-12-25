import { describe, expect, it } from 'vitest';
import type { LtMotion29, LtMotionContext29, LtMotionPhase29 } from '../kit/contract';
import { sampleLtBox29, sampleLtFromBox29 } from '../kit/conformance';
import { ltMotion29, ltMotionIds29 } from '../kit/index';

/*
 * sc-ltv2 (sweep B107): the ten items whose outgoing parts are native faces (the panel, accent or flare standing for
 * the outgoing band's) draw them in the outgoing look's colour, as the 38 others draw theirs on the overlay
 * (LtNodePaint29.fromInk): wholly the outgoing look's at the takeover's first frame, this look's by its end, and a
 * share between that follows the part's own morph. Only in a Bold takeover: a calm crossfade and a reduced cut draw
 * no morph, so their faces are this look's throughout (unchanged).
 */

const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(id);
  return motion;
};
const bold = (): LtMotionContext29 => ({
  box: sampleLtBox29(),
  movement: 'bold',
  reduced: false,
  from: sampleLtFromBox29(),
});

/** Each item's native faces that stand for the outgoing band's parts at the first frame. */
const OUTGOING_FACES: Readonly<Record<string, readonly ('panel' | 'accent' | 'flare')[]>> = {
  'sidebar-rise': ['panel', 'accent'],
  'ribbon-left': ['panel'],
  'ribbon-unfold': ['panel', 'accent'],
  'hairline-centre': ['accent'],
  'double-hairline': ['accent', 'flare'],
  'corner-brackets': ['panel', 'accent', 'flare'],
  'underline-sweep': ['accent'],
  'tab-pop-slide': ['accent'],
  'letter-drop': ['panel'],
  'letter-rise': ['panel'],
};

describe('native faces standing for the outgoing band are drawn in its look (B107)', () => {
  it.each(Object.entries(OUTGOING_FACES))(
    '%s: %j wholly the outgoing look at first, own at the end',
    (id, faces) => {
      const motion = motionOf(id);
      const ctx = bold();
      const first = motion.frame('takeover', 0, ctx).nativeFromInk;
      for (const face of faces) expect(first?.[face], `${face} at 0 ms`).toBeGreaterThanOrEqual(0.999);
      const end = motion.frame('takeover', motion.takeoverMs, ctx).nativeFromInk;
      for (const face of ['panel', 'accent', 'flare'] as const)
        expect(end?.[face] ?? 0, `${face} at the end`).toBeLessThanOrEqual(0.001);
      // Never back up once it has begun to ease, and always a share.
      for (const face of faces) {
        let was = 1;
        for (let k = 0; k <= 40; k++) {
          const share =
            motion.frame('takeover', (motion.takeoverMs * k) / 40, ctx).nativeFromInk?.[face] ?? 0;
          expect(share).toBeGreaterThanOrEqual(0);
          expect(share).toBeLessThanOrEqual(1);
          expect(share, `${face} at ${String(k)}/40`).toBeLessThanOrEqual(was + 1e-9);
          was = share;
        }
      }
    },
  );

  it.each(Object.keys(OUTGOING_FACES))(
    '%s: a calm crossfade and a reduced cut keep this look (unchanged)',
    (id) => {
      const motion = motionOf(id);
      for (const more of [{ movement: 'calm' as const }, { reduced: true }])
        for (let k = 0; k <= 10; k++)
          expect(
            motion.frame('takeover', (motion.takeoverMs * k) / 10, { ...bold(), ...more }).nativeFromInk,
          ).toBeUndefined();
    },
  );

  it('no item says it outside a takeover', () => {
    const phases: LtMotionPhase29[] = ['in', 'still', 'out'];
    for (const id of ltMotionIds29()) {
      const motion = motionOf(id);
      for (const phase of phases)
        for (let k = 0; k <= 4; k++)
          expect(
            motion.frame(phase, k * 150, { box: sampleLtBox29(), movement: 'bold', reduced: false })
              .nativeFromInk,
            `${id} ${phase}`,
          ).toBeUndefined();
    }
  });
});
