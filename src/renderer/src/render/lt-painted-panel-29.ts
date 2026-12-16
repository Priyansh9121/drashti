import type { ReviewedPoseFrame } from '../../../shared/lower-third-29';
import type { LtMotion29, LtMotionContext29, LtNode29 } from '../../../shared/lt-motion-29/contract';
import { ltReadingGround29 } from './lt-motion-overlay-29';

/**
 * How solid an item's panel is painted at rest, for the band's floor and the caps over its words (LowerThirdView:
 * paintedLook29 and groundUnder, shared/lower-third-styles.ts). A reviewed item's pose may hold its panel under 1
 * (0.85, 0.9): its alpha.29 motion's own still frame's panel where it sets one (it stands in for the pose there,
 * mergeReviewedNative29), else the reviewed pose's at rest; a pose with no panel paints none. An item that paints no
 * panel reads on its own reading ground where its scene draws one (plate-shutter's plane): 1, the look's ground. Where
 * it draws none (underline-ink, -dual, -sweep) it reads on the picture alone: 0, no band holds its words. An item that
 * is not reviewed draws its band whole: 1. Before the band is measured (no ctx), the reviewed pose alone.
 */
export function ltPaintedPanel29(
  rest: ReviewedPoseFrame | undefined,
  motion: LtMotion29 | null,
  ctx: LtMotionContext29 | null,
  scene: readonly LtNode29[] | null,
): number {
  if (!rest) return 1;
  const own = motion && ctx ? motion.frame('still', 0, ctx).native?.panel : undefined;
  const pose = own ?? rest.panel;
  const panel = pose ? Math.min(1, Math.max(0, pose.op ?? 1)) : 0;
  if (panel > 0) return panel;
  return scene?.some(ltReadingGround29) ? 1 : 0;
}
