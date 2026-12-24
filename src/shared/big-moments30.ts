/** Additive owner selections. Never used as a default for a new slide. */
export const BIG_MOMENTS_30 = [
  {
    kind: 'gold-dust',
    name: 'Gold dust',
    family: 'Big moments',
    tier: 'max',
    calmSafe: true,
    durationMs: 1600,
    nativeEffect: 'gold-dust',
  },
  {
    kind: 'photo-tunnel',
    name: 'Photo tunnel',
    family: 'Big moments',
    tier: 'max',
    calmSafe: true,
    durationMs: 1400,
    nativeEffect: 'photo-tunnel',
  },
  {
    kind: 'letter-portal',
    name: 'Through a letter',
    family: 'Big moments',
    tier: 'max',
    calmSafe: true,
    durationMs: 1500,
    nativeEffect: 'letter-portal',
  },
  {
    kind: 'line-drawing',
    name: 'Line drawing',
    family: 'Big moments',
    tier: 'max',
    calmSafe: true,
    durationMs: 1800,
    nativeEffect: 'line-drawing',
  },
  {
    kind: 'whirlwind',
    name: 'Whirlwind',
    family: 'Big moments',
    tier: 'max',
    calmSafe: true,
    durationMs: 2000,
    nativeEffect: 'whirlwind',
  },
  {
    kind: 'universes',
    name: 'Through the universes',
    family: 'Big moments',
    tier: 'max',
    calmSafe: true,
    durationMs: 2800,
    nativeEffect: 'universes',
  },
] as const;
export type BigMoment30 = (typeof BIG_MOMENTS_30)[number]['kind'];
export const isBigMoment30 = (kind: string): kind is BigMoment30 =>
  BIG_MOMENTS_30.some((item) => item.kind === kind);
/**
 * The first part of Whirlwind, the old slide still whole: its pictures are taken and its pieces cut meanwhile, and its
 * crack is not missed. Always, and by the clock: a key and its fill, or two halls, never play it out of step.
 */
export const WHIRLWIND_WAITS31 = 0.1;
/** The same of Through the universes, which is longer. */
export const UNIVERSES_WAIT = 0.06;
/** How long, as a share of it, a change shows the old slide whole while what it is drawn with is made ready. */
export const bigMomentWait = (kind: string): number =>
  kind === 'whirlwind' ? WHIRLWIND_WAITS31 : kind === 'universes' ? UNIVERSES_WAIT : 0;
/** Existing forty presets retain their exact bound; the owner gave these longer reviewed changes. */
export const phase2Maximum30 = (kind: string): number => (isBigMoment30(kind) ? 3000 : 1500);
/**
 * The least time (ms) a change takes, whatever is asked: its own, or `otherwise`. Through the universes needs 1.2
 * seconds: in less, its dark space is all there is time for, and the whole hall is darker for a moment than either
 * slide (flash-pixels).
 */
export const leastTime = (kind: string, otherwise: number): number =>
  kind === 'universes' ? 1200 : otherwise;

/** Explicit long-effect selection keeps Repeat's half-interval safety rule instead of silently shortening it. */
export function bigMomentRepeatSeconds30(kind: string, secondsEach: number, durationMs: number): number {
  return isBigMoment30(kind) ? Math.max(secondsEach, Math.ceil(durationMs / 500)) : secondsEach;
}
