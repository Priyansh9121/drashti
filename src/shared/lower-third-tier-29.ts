import type { LowerThirdTier } from './lower-third-choreographies';
import { CHOREOGRAPHIES } from './lower-third-choreographies';
import { LOWER_THIRD_ANIMATIONS } from './lower-third-animations';
import { DESIGN_MOTIONS } from './lower-third-design-motions';
import { LOWER_THIRD_MOTIONS, LOWER_THIRD_STYLES } from './lower-third-styles';
import { isTemplateStyle29 } from './lower-third-template-registration-29';
import { LOWER_THIRD_TIER_RULES_29, REVIEWED_LOWER_THIRD_TIERS_29 } from './lower-third-tier-data-29';

/** Classification policy; it neither validates/rewrites saved input nor creates drawing resources. */
export interface LowerThirdTierResolution {
  readonly tier: LowerThirdTier;
  readonly loop: boolean;
  readonly takeover: 'none' | 'morph';
  readonly gpuFallback: 'pro' | null;
  /** Unknown/partial input must keep its native drawing instead of receiving Standard's new fade. */
  readonly drawing: 'alpha28' | 'tiered';
}

const LEGACY_DRAWING: LowerThirdTierResolution = Object.freeze({
  tier: 'standard',
  loop: false,
  takeover: 'none',
  gpuFallback: null,
  drawing: 'alpha28',
});

const tiered = (tier: LowerThirdTier): LowerThirdTierResolution =>
  Object.freeze({
    tier,
    loop: tier !== 'standard',
    takeover: tier === 'standard' ? 'none' : 'morph',
    gpuFallback: tier === 'max' ? 'pro' : null,
    drawing: 'tiered',
  });
const POLICIES: Readonly<Record<LowerThirdTier, LowerThirdTierResolution>> = Object.freeze({
  standard: tiered('standard'),
  pro: tiered('pro'),
  max: tiered('max'),
});
const RANK: Readonly<Record<LowerThirdTier, number>> = { standard: 0, pro: 1, max: 2 };
const richer = (a: LowerThirdTier, b: LowerThirdTier): LowerThirdTier => (RANK[a] >= RANK[b] ? a : b);

// Native registry membership is authoritative; prefix guesses must never activate behavior for unknown IDs.
// Only whole-box fades are still. A line/word/letter fade remains an animated composition.
const WHOLE_FADES = new Set(['fade-quick', 'fade-steady', 'fade-slow']);
const ANIMATION_TIERS = new Map<string, LowerThirdTier>(
  LOWER_THIRD_ANIMATIONS.map((animation) => [
    animation.id,
    animation.unit === 'box' && WHOLE_FADES.has(animation.id) ? 'standard' : 'pro',
  ]),
);
for (const id of Object.keys(DESIGN_MOTIONS)) ANIMATION_TIERS.set(id, 'pro');
for (const [id, choreography] of Object.entries(CHOREOGRAPHIES))
  ANIMATION_TIERS.set(id, choreography.light ? 'max' : 'pro');
for (const [id, tier] of Object.entries(REVIEWED_LOWER_THIRD_TIERS_29)) ANIMATION_TIERS.set(id, tier);

const STYLE_TIERS = new Map<string, LowerThirdTier>(LOWER_THIRD_STYLES.map((style) => [style, 'standard']));
for (const rule of LOWER_THIRD_TIER_RULES_29) {
  if (rule.origin !== 'ui29-proposal') continue;
  // The saved style carries a new design's structural/3D identity even after the user edits its animation.
  STYLE_TIERS.set(rule.style, rule.tier);
  ANIMATION_TIERS.set(rule.animation, rule.tier);
  // Renamed unshipped proposal IDs remain policy-compatible; aliases never register a style or animation.
  if (rule.previousStyle) STYLE_TIERS.set(rule.previousStyle, rule.tier);
  if (rule.previousAnimation) ANIMATION_TIERS.set(rule.previousAnimation, rule.tier);
}
const MOTIONS = new Set<string>(LOWER_THIRD_MOTIONS);
const INVALID = Symbol('accessor');

function dataRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Read data properties only: never invoke a saved object's getter or inherit a forged field. */
function ownData(record: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  if (!descriptor) return undefined;
  return 'value' in descriptor ? (descriptor.value as unknown) : INVALID;
}

const shortId = (value: unknown): value is string => typeof value === 'string' && value.length <= 256;

/** Resolve saved fields, never the library UUID or a claimed tier/template name. */
export function resolveLowerThirdTier(saved: unknown): LowerThirdTierResolution {
  try {
    if (!dataRecord(saved)) return LEGACY_DRAWING;
    const look = ownData(saved, 'look');
    if (!dataRecord(look)) return LEGACY_DRAWING;
    const animation = ownData(saved, 'animation');
    const out = ownData(saved, 'outAnimation');
    const styleValue = ownData(look, 'style');
    const motionValue = ownData(look, 'motion');
    const style = styleValue === undefined ? 'box' : styleValue;
    const motion = motionValue === undefined ? 'none' : motionValue;
    const outAnimation = out === undefined ? animation : out;
    if (!shortId(animation) || !shortId(outAnimation) || !shortId(style) || !shortId(motion))
      return LEGACY_DRAWING;
    const incomingTier = ANIMATION_TIERS.get(animation);
    const outgoingTier = ANIMATION_TIERS.get(outAnimation);
    const styleTier = STYLE_TIERS.get(style);
    if (!incomingTier || !outgoingTier || !styleTier || !MOTIONS.has(motion)) return LEGACY_DRAWING;
    // An alpha.29 template draws its own authored scene, so its style is its tier: the animation, exit or background
    // motion it is saved with never makes it richer. A Standard one has no loop or takeover to draw at Pro or Max.
    if (isTemplateStyle29(style)) return POLICIES[styleTier];
    const tier = richer(
      richer(incomingTier, outgoingTier),
      richer(styleTier, motion === 'none' ? 'standard' : 'pro'),
    );
    return POLICIES[tier];
  } catch {
    // Revoked/hostile proxies can throw even during descriptor/prototype reads. Keep the native drawing.
    return LEGACY_DRAWING;
  }
}
