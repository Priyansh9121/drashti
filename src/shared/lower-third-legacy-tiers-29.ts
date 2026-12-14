import type { LowerThirdTier } from './lower-third-choreographies';
import { LOWER_THIRD_TIER_RULES_29 } from './lower-third-tier-data-29';

/**
 * Effective gallery tiers from the original alpha.28 animation/background source audit.
 * Saved inputs and historical choreography descriptors stay intact.
 * Evidence: reports/ui29/motion/LT-RETIER-108-EVIDENCE.json, SHA256
 * 5589e328f38207906693a9a791e7bbbde8304ad6efa45fbbb6ec2697b1796987.
 */
export const LEGACY_LOWER_THIRD_TIERS: Readonly<Partial<Record<string, LowerThirdTier>>> = Object.freeze(
  Object.fromEntries(
    LOWER_THIRD_TIER_RULES_29.filter((rule) => rule.origin === 'alpha28').map((rule) => [rule.id, rule.tier]),
  ),
);

/** Undefined for new designs: this inventory only classifies the 108 existing templates. */
export const legacyLowerThirdTier = (id: string): LowerThirdTier | undefined =>
  Object.hasOwn(LEGACY_LOWER_THIRD_TIERS, id) ? LEGACY_LOWER_THIRD_TIERS[id] : undefined;
