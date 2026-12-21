import { LOWER_THIRD_STYLE_KEYS_30, isLowerThirdStyle30 } from './lower-third-identity-30';
import type { LowerThirdTier } from './lower-third-choreographies';
import { CHOREOGRAPHIES } from './lower-third-choreographies';
import { LOWER_THIRD_ANIMATIONS } from './lower-third-animations';
import { DESIGN_MOTIONS } from './lower-third-design-motions';
import { LOWER_THIRD_MOTIONS, LOWER_THIRD_STYLES } from './lower-third-styles';
import { isTemplateStyle29 } from './lower-third-template-registration-29';
import { LOWER_THIRD_TIER_RULES_29, REVIEWED_LOWER_THIRD_TIERS_29 } from './lower-third-tier-data-29';
import { cutText } from './text';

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
// Classify only members of the exact registry, never an arbitrary prefix match.
for (const style of LOWER_THIRD_STYLE_KEYS_30)
  STYLE_TIERS.set(
    style,
    style.startsWith('lt30-ST-') ? 'standard' : style.startsWith('lt30-PR-') ? 'pro' : 'max',
  );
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
const known = (value: unknown, ids: ReadonlyMap<string, unknown> | ReadonlySet<string>): boolean =>
  shortId(value) && ids.has(value);

/** A saved value as a log line names it: a short id quoted, anything else by its kind (never its contents). */
const named = (value: unknown): string =>
  typeof value === 'string' ? JSON.stringify(cutText(value, 64)) : value === null ? 'null' : typeof value;
const UNKNOWN_SAID = new Set<string>();
const UNKNOWN_SAID_MAX = 64;

/** Said once per template and saved fields (the resolver runs at every drawing), to the window's or main's log. */
function unknownOnce(style: string, fields: readonly unknown[]): void {
  const line = `${style} saved with ${fields.map(named).join(' / ')}`;
  if (UNKNOWN_SAID.has(line) || UNKNOWN_SAID.size >= UNKNOWN_SAID_MAX) return;
  UNKNOWN_SAID.add(line);
  console.warn(
    `Lower third template ${line} (animation / out / background motion): one is not known here, so it plays its own animation at its own tier.`,
  );
}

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
    // An alpha.29 template draws its own authored scene, so its style is its tier: the animation, exit or background
    // motion it is saved with never makes it richer. A Standard one has no loop or takeover to draw at Pro or Max. Its
    // lengths are its own animation's too (lower-third-template-length-29.ts). One saved with an animation, exit or
    // background motion this Drashti does not know (a hand-edited or corrupted file: the schema refuses them) plays
    // its own animation at that tier and says so once: never the legacy drawing, which for a template is no frame.
    const templateStyle =
      isTemplateStyle29(style) || (typeof style === 'string' && isLowerThirdStyle30(style))
        ? style
        : undefined;
    const templateTier = templateStyle === undefined ? undefined : STYLE_TIERS.get(templateStyle);
    if (templateStyle !== undefined && templateTier) {
      if (
        !known(animation, ANIMATION_TIERS) ||
        !known(outAnimation, ANIMATION_TIERS) ||
        !known(motion, MOTIONS)
      )
        unknownOnce(templateStyle, [animation, outAnimation, motion]);
      return POLICIES[templateTier];
    }
    if (!shortId(animation) || !shortId(outAnimation) || !shortId(style) || !shortId(motion))
      return LEGACY_DRAWING;
    const incomingTier = ANIMATION_TIERS.get(animation);
    const outgoingTier = ANIMATION_TIERS.get(outAnimation);
    const styleTier = STYLE_TIERS.get(style);
    if (!incomingTier || !outgoingTier || !styleTier || !MOTIONS.has(motion)) return LEGACY_DRAWING;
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
