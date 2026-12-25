import { animationById, type LowerThirdAnimation } from '../designs/lower-third-animations';
import { TEMPLATE_REGISTRATIONS_29 } from './lower-third-template-registration';

/** Each alpha.29 template's own animation: its plan's in and out (lower-third-template-animation.ts). */
const OWN = new Map<string, string>(TEMPLATE_REGISTRATIONS_29.map((row) => [row.style, row.animation]));

/**
 * The animation whose lengths a lower third's in or out runs for. An alpha.29 template draws its own plan, so its own
 * animation (the plan's in and out) owns those lengths, whatever animation or out it was saved with, as its style owns
 * its tier (lower-third-tier.ts): a saved one never cuts its in short nor holds its end. Any other lower third: its
 * saved in, or its own out. Light: main reads it too (network/pictures/slide-picture.ts), never the template designs.
 */
export function lowerThirdLengthAnimation29(
  lowerThird: {
    readonly look: { readonly style?: string | undefined };
    readonly animation: string;
    readonly outAnimation?: string | undefined;
  },
  phase: 'in' | 'out',
): LowerThirdAnimation {
  const own = typeof lowerThird.look.style === 'string' ? OWN.get(lowerThird.look.style) : undefined;
  if (own !== undefined) return animationById(own);
  return animationById(
    phase === 'out' ? (lowerThird.outAnimation ?? lowerThird.animation) : lowerThird.animation,
  );
}
