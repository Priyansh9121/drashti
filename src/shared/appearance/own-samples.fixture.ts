import type { Appearance, AppearanceBase } from './appearances';
import { madeAppearance, OWN_PREFIX } from './derive';
import { oklchToHex } from './oklch';
import { appearanceProblems } from './rules';

/*
 * A person's own colours, made up for the tests that measure a rule: the ones a person could make in the Appearance
 * window, dark and light, from main colours all round the colour circle in four strengths, at the edges of the hues the
 * owner never wants (green to teal, purple by way of pink to maroon: derive.ts), and with no hue at all. Until alpha.31
 * those tests measured the 84 built-in looks; the samples are at least as many. One the window refuses, because it is
 * too close to a state, is no sample (nobody can have it), but is among all that were made.
 */

const HUES = Array.from({ length: 24 }, (_, i) => i * 15);
/** Lightness and chroma: a deep one, a middle one, a soft one and a light, strong one. */
const STRENGTHS = [
  [0.45, 0.13],
  [0.55, 0.09],
  [0.65, 0.1],
  [0.8, 0.13],
] as const;
/** Either side of where the hues the owner never wants begin and end. */
const EDGES = [98, 102, 228, 232, 288, 292, 18, 22];

export const SAMPLE_ACCENTS: readonly string[] = [
  ...new Set([
    ...HUES.flatMap((h) => STRENGTHS.map(([l, c]) => oklchToHex({ l, c, h }))),
    ...EDGES.map((h) => oklchToHex({ l: 0.6, c: 0.11, h })),
    '#888888',
    '#ffffff',
    '#000000',
  ]),
];

/** Every colour made from those, the ones the window refuses among them. */
export const OWN_MADE: readonly Appearance[] = (['dark', 'light'] as const).flatMap((base: AppearanceBase) =>
  SAMPLE_ACCENTS.map((accent) =>
    madeAppearance(`${OWN_PREFIX}${base}-${accent.slice(1)}`, `Own ${base} ${accent}`, base, accent),
  ),
);

/** The ones a person can make: each meets every rule for what is drawn from it (rules.ts, checkAccent). */
export const OWN_SAMPLES: readonly Appearance[] = OWN_MADE.filter((a) => appearanceProblems(a).length === 0);
